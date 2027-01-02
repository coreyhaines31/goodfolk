import "server-only";

// LinkedIn numbers through Treg (https://treg.to), which reads public profiles and posts through
// several data providers. LinkedIn's own API gives impressions only to apps approved for its
// Community Management API, so Treg supplies likes, comments, reposts, and followers until then.
// Each call is billed to the Treg account behind TREG_API_KEY (about $0.001 to $0.004), capped below.

const MAX_COST_USD = "0.02";

export async function call<T>(endpoint: string, body: Record<string, unknown>): Promise<T | null> {
  const res = await fetch(`https://treg.to/call/${endpoint}`, {
    method: "POST",
    headers: {
      "X-Treg-Token": process.env.TREG_API_KEY!,
      "X-Treg-Route-Max-Cost": MAX_COST_USD,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
    // A slow provider shouldn't hang a page or a daily job.
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Treg ${endpoint} returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return ((await res.json()) as { output?: T }).output ?? null;
}

export const tregConfigured = () => Boolean(process.env.TREG_API_KEY);

export async function linkedinFollowers(linkedinUrl: string) {
  const output = await call<{ followers?: number | null }>("treg.linkedin.user.profile", { linkedin_url: linkedinUrl });
  return typeof output?.followers === "number" ? output.followers : null;
}

export async function linkedinRecentPosts(linkedinUrl: string, limit = 30) {
  const output = await call<{ posts?: unknown[] }>("treg.linkedin.user.posts", { linkedin_url: linkedinUrl, limit });
  return (output?.posts ?? []).map(readPostRow);
}

// Public LinkedIn posts matching a keyword from the last month, for Discover. Rows carry url,
// text, author_name, author_url, posted_at, reactions and comments.
export async function linkedinSearchPosts(q: string) {
  const output = await call<{ posts?: unknown[] }>("treg.linkedin.search.posts", { q, date_posted: "last-month" });
  return (output?.posts ?? []).map(readPostRow);
}

export type LinkedInPostStats = {
  ids: string[];
  text: string;
  likes: number | null;
  comments: number | null;
  reposts: number | null;
  url: string | null;
  postedAt: Date | null;
  authorName: string | null;
  authorUrl: string | null;
};

// Treg returns each provider's own row shape, so we look for the fields by name anywhere in the row.
export function readPostRow(row: unknown): LinkedInPostStats {
  const leaves: [string, unknown][] = [];
  const walk = (value: unknown, key: string) => {
    if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, k);
    } else leaves.push([key, value]);
  };
  walk(row, "");
  const count = (pattern: RegExp) => {
    const hit = leaves.find(([k, v]) => pattern.test(k) && typeof v === "number");
    return hit ? (hit[1] as number) : null;
  };
  const text = leaves.find(([k, v]) => /^(text|commentary|content|post_?text|description)$/i.test(k) && typeof v === "string");
  const string = (pattern: RegExp) => leaves.find(([k, v]) => pattern.test(k) && typeof v === "string" && v)?.[1] as string | undefined;
  const url = string(/^(url|post_?url|share_?url|permalink)$/i);
  const postedAt = new Date(string(/^(posted_?at|published_?at|created_?at|date)$/i) ?? NaN);
  return {
    url: url?.startsWith("https://") ? url : null,
    postedAt: Number.isNaN(postedAt.getTime()) ? null : postedAt,
    authorName: string(/^(author_?name|full_?name)$/i) ?? null,
    authorUrl: string(/^(author_?url|author_?profile_?url|profile_?url)$/i) ?? null,
    ids: leaves.filter(([, v]) => typeof v === "string" && /urn:li:|\d{15,}/.test(v as string)).flatMap(([, v]) => (v as string).match(/\d{15,}/g) ?? []),
    text: (text?.[1] as string | undefined) ?? "",
    likes: count(/^(num_?)?(likes?|reactions?)(_?count)?$|^total_?reactions?(_?count)?$|^(like|reaction)_?count$/i),
    comments: count(/^(num_?)?comments?(_?count)?$|^comment_?count$/i),
    reposts: count(/^(num_?)?(reposts?|shares?|reshares?)(_?count)?$|^(repost|share)_?count$/i),
  };
}

// Finds the row for a post goodfolk published: by the numeric ID in its URN, else by its opening words.
export function matchLinkedInPost(rows: LinkedInPostStats[], share: { externalId: string | null; text: string | null }) {
  const id = share.externalId?.match(/\d{15,}/)?.[0];
  const byId = id && rows.find((r) => r.ids.includes(id));
  if (byId) return byId;
  const start = normalize(share.text ?? "").slice(0, 80);
  return start.length >= 20 ? rows.find((r) => normalize(r.text).startsWith(start)) : undefined;
}

const normalize = (s: string) => s.replace(/\\(.)/g, "$1").replace(/\s+/g, " ").trim().toLowerCase();
