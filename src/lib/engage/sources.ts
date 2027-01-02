import "server-only";
import { db } from "@/lib/db";
import type { Network } from "@/lib/networks";
import { linkedinRecentPosts } from "@/lib/treg";
import { safePostUrl, targetsToRead } from "./targets";

// Recent posts from the target accounts and prospects admins add on Engage. X targets are read
// with one recent search per 20 or so handles (X_BEARER_TOKEN, billed per post read, at most 50 a
// search). LinkedIn targets are read through Treg (TREG_API_KEY), one call per profile for up to
// 10 profiles a read, about $0.004 each. Without a network's key its targets are
// skipped and Engage says which key they need.

export const targetKey: Record<Network, string> = { twitter: "X_BEARER_TOKEN", linkedin: "TREG_API_KEY" };
export const canRead = (network: string) => Boolean(process.env[targetKey[network as Network]]);

const POST_DAYS = 7;
const KEEP_DAYS = 14;
const MAX_QUERY = 480;

// Whether a read would cover any target now (see targetsToRead).
export function targetsNeedFetch(targets: { network: string; fetchedAt: Date | null }[], now = Date.now()) {
  const due = targetsToRead(targets, canRead, now);
  return due.x.length + due.linkedin.length > 0;
}

type Tweet = { id: string; text: string; author_id: string; created_at: string };
type XUser = { id: string; name: string; username: string };

async function searchX(query: string, since: Date) {
  const params = new URLSearchParams({
    query,
    max_results: "50",
    start_time: since.toISOString(),
    "tweet.fields": "created_at,author_id",
    expansions: "author_id",
    "user.fields": "username,name",
  });
  const res = await fetch(`https://api.x.com/2/tweets/search/recent?${params}`, {
    headers: { Authorization: `Bearer ${process.env.X_BEARER_TOKEN}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`X returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as { data?: Tweet[]; includes?: { users?: XUser[] } };
}

// Groups handles into "(from:a OR from:b) -is:retweet -is:reply" queries under X's length limit.
function xQueries(handles: string[]) {
  const groups: string[][] = [];
  for (const h of handles) {
    const last = groups.at(-1);
    if (last && `(${[...last, h].map((x) => `from:${x}`).join(" OR ")}) -is:retweet -is:reply`.length <= MAX_QUERY) last.push(h);
    else groups.push([h]);
  }
  return groups;
}

const nameFromUrl = (url: string) =>
  decodeURIComponent(url.split("/").filter(Boolean).pop() ?? "LinkedIn member")
    .replace(/-[0-9a-f]{6,}$/i, "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

type Found = { targetId: string; network: Network; externalId: string; url: string; authorName: string; authorHandle: string | null; text: string; postedAt: Date };

// Reads the workspace's targets that are due (see targetsToRead; force for "Read now") and stores
// their posts from the last week. One target or search failing records its error on those targets
// and doesn't stop the rest. Targets are marked read only after their posts are saved, so a failed
// save leaves them due.
export async function fetchTargetPosts(organizationId: string, { force = false } = {}) {
  const started = new Date();
  const { x, linkedin } = targetsToRead(await db.engageTarget.findMany({ where: { organizationId } }), canRead, started.getTime(), force);
  const since = new Date(started.getTime() - POST_DAYS * 86_400_000);
  const found: Found[] = [];
  const marks: { ids: string[]; error: string | null }[] = [];
  const done = (ids: string[], error: string | null) => marks.push({ ids, error });

  if (x.length) {
    const byHandle = new Map(x.map((t) => [t.handle.toLowerCase(), t]));
    for (const group of xQueries(x.map((t) => t.handle))) {
      const ids = group.map((h) => byHandle.get(h.toLowerCase())!.id);
      try {
        const page = await searchX(`(${group.map((h) => `from:${h}`).join(" OR ")}) -is:retweet -is:reply`, since);
        const users = new Map((page.includes?.users ?? []).map((u) => [u.id, u]));
        for (const t of page.data ?? []) {
          const user = users.get(t.author_id);
          const target = user && byHandle.get(user.username.toLowerCase());
          const url = user && safePostUrl(`https://x.com/${user.username}/status/${t.id}`, "twitter");
          if (!user || !target || !url) continue;
          found.push({
            targetId: target.id,
            network: "twitter",
            externalId: t.id,
            url,
            authorName: user.name,
            authorHandle: `@${user.username}`,
            text: t.text,
            postedAt: new Date(t.created_at),
          });
        }
        done(ids, null);
      } catch (err) {
        console.error("Engage X targets", err);
        done(ids, (err as Error).message.slice(0, 300));
      }
    }
  }

  // targetsToRead picks the least recently read first, so a long list takes turns across reads.
  if (linkedin.length) {
    for (const target of linkedin) {
      try {
        for (const row of await linkedinRecentPosts(target.handle, 5)) {
          const url = row.url && safePostUrl(row.url, "linkedin");
          if (!url || !row.postedAt || row.postedAt < since || !row.text.trim()) continue;
          found.push({
            targetId: target.id,
            network: "linkedin",
            externalId: row.ids[0] ?? url,
            url,
            authorName: row.authorName ?? nameFromUrl(target.handle),
            authorHandle: null,
            text: row.text,
            postedAt: row.postedAt,
          });
        }
        done([target.id], null);
      } catch (err) {
        console.error("Engage LinkedIn target", target.handle, err);
        done([target.id], (err as Error).message.slice(0, 300));
      }
    }
  }

  for (const post of found) {
    const data = { ...post, fetchedAt: started };
    await db.engagePost.upsert({
      where: { organizationId_network_externalId: { organizationId, network: post.network, externalId: post.externalId } },
      create: { ...data, organizationId },
      update: data,
    });
  }
  for (const { ids, error } of marks) {
    await db.engageTarget.updateMany({ where: { organizationId, id: { in: ids } }, data: { fetchedAt: started, error } });
  }
  await db.engagePost.deleteMany({ where: { organizationId, postedAt: { lt: new Date(started.getTime() - KEEP_DAYS * 86_400_000) } } });
  return { fetched: found.length };
}
