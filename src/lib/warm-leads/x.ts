import "server-only";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import type { EngagerSource, FoundEngagement } from "./provider";
import { RateLimited } from "./queue";
import { isDirectReply, type XReply } from "./x-rows";

// X engagers for a teammate's post: who liked it, reposted it, quoted it and replied to it.
// X shows a post's likers only to its author, so likes are read with the teammate's own token
// (the like.read scope; people who connected X before warm leads need to reconnect). Reposts,
// quotes and replies also work with the app's X_BEARER_TOKEN when the teammate's token doesn't.
// Replies come from recent search, which covers the last 7 days; the daily job keeps up with that.
// Each list reads one page of up to 100 people, and X bills each read on its pay-per-use plan.

const API = "https://api.x.com/2";
const USER_FIELDS = "username,name,description";

type XUser = { id: string; name: string; username: string; description?: string };
type Tweet = XReply & { id: string; author_id: string; created_at?: string; text: string };
type Page<T> = { data?: T[]; includes?: { users?: XUser[] }; meta?: { next_token?: string } };

class XError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function get<T>(token: string, path: string, params: Record<string, string>): Promise<Page<T>> {
  const res = await fetch(`${API}${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } });
  // A 429 is X's rate limit, per app or per person: stop and let the next run retry.
  if (res.status === 429) throw new RateLimited(`X rate limit (reset ${res.headers.get("x-rate-limit-reset") ?? "unknown"})`);
  if (!res.ok) throw new XError(res.status, `X returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<Page<T>>;
}

const person = (u: XUser) => ({
  engagerKey: `twitter:${u.id}`,
  engagerName: u.name || `@${u.username}`,
  engagerHandle: `@${u.username}`,
  engagerUrl: `https://x.com/${u.username}`,
  engagerHeadline: u.description?.trim() || null,
});

const xOAuthConfigured = () => Boolean(process.env.X_CLIENT_ID && process.env.X_CLIENT_SECRET);

export const xEngagers: EngagerSource = {
  id: "x",
  network: "twitter",
  label: "X",
  coverage: { like: "full", comment: "full", repost: "full" },
  status() {
    if (xOAuthConfigured()) {
      return { ready: true, summary: "Likes, replies, reposts and quotes, read with each teammate's own X connection.", needs: null };
    }
    if (process.env.X_BEARER_TOKEN) {
      return {
        ready: true,
        summary: "Replies, reposts and quotes. Likes aren't included: X shows them only to the post's author.",
        needs: "X_CLIENT_ID and X_CLIENT_SECRET, so teammates can connect X and goodfolk can read who liked their posts",
      };
    }
    return {
      ready: false,
      summary: "X engagers aren't connected.",
      needs: "X_CLIENT_ID and X_CLIENT_SECRET (so teammates connect X), or X_BEARER_TOKEN for replies, reposts and quotes only",
    };
  },
  async fetchEngagers(share) {
    const account = await db.account.findFirst({ where: { userId: share.user.id, providerId: "twitter" }, select: { id: true, accountId: true } });
    let userToken: string | null = null;
    if (account && xOAuthConfigured()) {
      try {
        userToken = (await auth.api.getAccessToken({ body: { accountId: account.id, userId: share.user.id } })).accessToken ?? null;
      } catch (err) {
        console.error("Warm leads X token", share.user.id, err);
      }
    }
    const appToken = process.env.X_BEARER_TOKEN ?? null;
    const token = userToken ?? appToken;
    if (!token) throw new Error("No X token: the teammate isn't connected to X and X_BEARER_TOKEN isn't set.");

    const found: FoundEngagement[] = [];
    const notes: string[] = [];
    const failures: string[] = [];
    const id = share.externalId;

    // Likes: only the author's own token can see them.
    if (userToken) {
      try {
        const page = await get<XUser>(userToken, `/tweets/${id}/liking_users`, { max_results: "100", "user.fields": USER_FIELDS });
        for (const u of page.data ?? []) found.push({ kind: "like", ...person(u), commentText: null, engagedAt: null });
        if (page.meta?.next_token) notes.push("Showing the first 100 likes.");
      } catch (err) {
        if (err instanceof RateLimited) throw err;
        if (err instanceof XError && (err.status === 401 || err.status === 403)) notes.push("Likes need X reconnected on Connections.");
        else failures.push(`likes: ${(err as Error).message}`);
      }
    } else if (xOAuthConfigured()) {
      notes.push(account ? "Likes need X reconnected on Connections." : "Likes need X connected on Connections.");
    }

    const addTweets = (page: Page<Tweet>, kind: "repost" | "comment") => {
      const users = new Map((page.includes?.users ?? []).map((u) => [u.id, u]));
      for (const t of page.data ?? []) {
        const u = users.get(t.author_id);
        if (!u || (kind === "comment" && !isDirectReply(t, id))) continue;
        found.push({ kind, ...person(u), commentText: t.text, engagedAt: t.created_at ? new Date(t.created_at) : null });
      }
    };
    const readers: [string, () => Promise<void>][] = [
      [
        "reposts",
        async () => {
          const page = await get<XUser>(token, `/tweets/${id}/retweeted_by`, { max_results: "100", "user.fields": USER_FIELDS });
          for (const u of page.data ?? []) found.push({ kind: "repost", ...person(u), commentText: null, engagedAt: null });
        },
      ],
      [
        "quotes",
        async () => {
          const page = await get<Tweet>(token, `/tweets/${id}/quote_tweets`, {
            max_results: "100",
            "tweet.fields": "created_at,author_id",
            expansions: "author_id",
            "user.fields": USER_FIELDS,
          });
          addTweets(page, "repost");
        },
      ],
      [
        "replies",
        async () => {
          const page = await get<Tweet>(token, "/tweets/search/recent", {
            query: `conversation_id:${id} is:reply`,
            max_results: "100",
            "tweet.fields": "created_at,author_id,referenced_tweets",
            expansions: "author_id",
            "user.fields": USER_FIELDS,
          });
          addTweets(page, "comment");
        },
      ],
    ];
    for (const [what, read] of readers) {
      try {
        await read();
      } catch (err) {
        if (err instanceof RateLimited) throw err;
        failures.push(`${what}: ${(err as Error).message}`);
      }
    }

    if (failures.length === readers.length + (userToken ? 1 : 0)) throw new Error(failures.join(" · "));
    if (failures.length) notes.push(`Couldn't read ${failures.map((f) => f.split(":")[0]).join(", ")} this time.`);
    // The teammate's own likes, reposts and replies in their thread aren't leads.
    const own = account ? `twitter:${account.accountId}` : null;
    return { found: found.filter((f) => f.engagerKey !== own), note: notes.join(" ") || null };
  },
};
