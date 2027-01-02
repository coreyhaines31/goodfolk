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
// Each list reads up to MAX_PAGES pages of 100, and X bills each read on its pay-per-use plan.

const API = "https://api.x.com/2";
const USER_FIELDS = "username,name,description";
const TWEET_PARAMS = { "tweet.fields": "created_at,author_id,referenced_tweets", expansions: "author_id", "user.fields": USER_FIELDS };
// Up to 500 people per list. Each page is billed, so a viral post doesn't run up the bill.
const MAX_PAGES = 5;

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

async function getOne<T>(token: string, path: string, params: Record<string, string>): Promise<T> {
  // A stuck request shouldn't eat the job's time budget.
  const res = await fetch(`${API}${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
  // A 429 is X's rate limit, per app or per person: stop and let the next run retry.
  if (res.status === 429) throw new RateLimited(`X rate limit (reset ${res.headers.get("x-rate-limit-reset") ?? "unknown"})`);
  if (!res.ok) throw new XError(res.status, `X returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<T>;
}

// Follows next_token for up to MAX_PAGES pages of 100. more says X had even more.
async function pages<T>(token: string, path: string, params: Record<string, string>, cursor = "pagination_token") {
  const data: T[] = [];
  const users = new Map<string, XUser>();
  let next: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await getOne<Page<T>>(token, path, { ...params, max_results: "100", ...(next && { [cursor]: next }) });
    data.push(...(res.data ?? []));
    for (const u of res.includes?.users ?? []) users.set(u.id, u);
    next = res.meta?.next_token;
    if (!next) break;
  }
  return { data, users, more: Boolean(next) };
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

    const id = share.externalId;
    const found: FoundEngagement[] = [];
    const notes: string[] = [];
    const failures: string[] = [];
    let succeeded = 0;
    // Runs one read; a rate limit stops the whole source, anything else is recorded and skipped.
    const attempt = async (what: string, read: () => Promise<void>, onError?: (err: unknown) => boolean) => {
      try {
        await read();
        succeeded++;
      } catch (err) {
        if (err instanceof RateLimited) throw err;
        if (!onError?.(err)) failures.push(`${what}: ${(err as Error).message}`);
      }
    };
    const truncated = (what: string, more: boolean) => more && notes.push(`Showing the first ${MAX_PAGES * 100} ${what}.`);

    // The author's own X ID, so their likes, reposts and replies in their own thread aren't leads.
    // Without their X connection, one lookup of the post tells us.
    let ownId = account?.accountId ?? null;
    if (!ownId) {
      try {
        ownId = (await getOne<{ data?: { author_id?: string } }>(token, `/tweets/${id}`, { "tweet.fields": "author_id" })).data?.author_id ?? null;
      } catch (err) {
        if (err instanceof RateLimited) throw err;
        // Unknown author: keep reading; at worst their own reply shows up once.
      }
    }

    // Likes: only the author's own token can see them.
    if (userToken) {
      await attempt(
        "likes",
        async () => {
          const { data, more } = await pages<XUser>(userToken!, `/tweets/${id}/liking_users`, { "user.fields": USER_FIELDS });
          for (const u of data) found.push({ kind: "like", ...person(u), commentText: null, engagedAt: null, externalId: null });
          truncated("likes", more);
        },
        (err) => {
          if (!(err instanceof XError && (err.status === 401 || err.status === 403))) return false;
          notes.push("Likes need X reconnected on Connections.");
          return true;
        },
      );
    } else if (xOAuthConfigured()) {
      notes.push(account ? "Likes need X reconnected on Connections." : "Likes need X connected on Connections.");
    }

    const addTweets = (data: Tweet[], users: Map<string, XUser>, kind: "repost" | "comment") => {
      for (const t of data) {
        const u = users.get(t.author_id);
        if (!u || (kind === "comment" && !isDirectReply(t, id))) continue;
        found.push({ kind, ...person(u), commentText: t.text, engagedAt: t.created_at ? new Date(t.created_at) : null, externalId: t.id });
      }
    };
    await attempt("reposts", async () => {
      const { data, more } = await pages<XUser>(token, `/tweets/${id}/retweeted_by`, { "user.fields": USER_FIELDS });
      for (const u of data) found.push({ kind: "repost", ...person(u), commentText: null, engagedAt: null, externalId: null });
      truncated("reposts", more);
    });
    await attempt("quotes", async () => {
      const { data, users, more } = await pages<Tweet>(token, `/tweets/${id}/quote_tweets`, TWEET_PARAMS);
      addTweets(data, users, "repost");
      truncated("quotes", more);
    });
    await attempt("replies", async () => {
      const { data, users, more } = await pages<Tweet>(token, "/tweets/search/recent", { ...TWEET_PARAMS, query: `conversation_id:${id} is:reply` }, "next_token");
      addTweets(data, users, "comment");
      truncated("replies", more);
    });

    // Nothing could be read, even if likes only needed a reconnect: that's a failed read, not an empty post.
    if (succeeded === 0) throw new Error([...failures, ...notes].join(" · ") || "No X endpoint could be read.");
    if (failures.length) notes.push(`Couldn't read ${failures.map((f) => f.split(":")[0]).join(", ")} this time.`);
    const own = ownId ? `twitter:${ownId}` : null;
    return { found: found.filter((f) => f.engagerKey !== own), note: notes.join(" ") || null };
  },
};
