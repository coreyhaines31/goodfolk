import "server-only";
import { matchTopic, watchedAccounts } from "./niche";
import type { DiscoverProvider, NichePost } from "./provider";
import { MIN_BREAKOUT, scoreBreakout } from "./score";

// X recent search (last 7 days) with an app-only bearer token (X_BEARER_TOKEN, from the app's
// "Keys and tokens" page). X shares impressions for every public post, so breakouts compare
// impressions against the author's median over their last 20 original posts. X bills each post
// read on the pay-per-use plan; one refresh reads at most 100 search results and 20 posts for
// each of MAX_AUTHORS authors.

const API = "https://api.x.com/2";
const MAX_AUTHORS = 10;
// Basic and pay-per-use plans allow 512 characters per query.
const MAX_QUERY = 480;

type Metrics = { impression_count?: number; like_count?: number; reply_count?: number; retweet_count?: number; quote_count?: number };
type Tweet = { id: string; text: string; author_id: string; created_at: string; public_metrics?: Metrics };
type User = { id: string; name: string; username: string };

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${API}${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${process.env.X_BEARER_TOKEN}` } });
  if (!res.ok) throw new Error(`X returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<T>;
}

const engagements = (m: Metrics = {}) => (m.like_count ?? 0) + (m.reply_count ?? 0) + (m.retweet_count ?? 0) + (m.quote_count ?? 0);
const quote = (term: string) => (/\s/.test(term) ? `"${term.replace(/"/g, "")}"` : term);

// Joins terms with OR until the query would run past X's limit.
function anyOf(terms: string[], suffix: string) {
  const picked: string[] = [];
  for (const term of terms) {
    if (`(${[...picked, term].join(" OR ")}) ${suffix}`.length > MAX_QUERY) break;
    picked.push(term);
  }
  return picked.length ? `(${picked.join(" OR ")}) ${suffix}` : null;
}

export const xProvider: DiscoverProvider = {
  id: "x",
  label: "X recent search",
  example: false,
  network: "twitter",
  async fetchNichePosts({ topics, keywords, accounts, network }) {
    if (network && network !== "twitter") return [];
    const terms = [...topics, ...keywords].map((t) => t.trim()).filter(Boolean);
    const handles = watchedAccounts(accounts).x;
    const queries = [
      anyOf(terms.map(quote), "-is:retweet -is:reply lang:en"),
      anyOf(handles.map((h) => `from:${h}`), "-is:retweet -is:reply"),
    ].filter(Boolean) as string[];

    const tweets = new Map<string, Tweet>();
    const users = new Map<string, User>();
    for (const query of queries) {
      const page = await get<{ data?: Tweet[]; includes?: { users?: User[] } }>("/tweets/search/recent", {
        query,
        max_results: "50",
        sort_order: "relevancy",
        "tweet.fields": "public_metrics,created_at,author_id",
        expansions: "author_id",
        "user.fields": "username,name",
      });
      for (const t of page.data ?? []) tweets.set(t.id, t);
      for (const u of page.includes?.users ?? []) users.set(u.id, u);
    }

    // Look up the authors of the most engaging posts only: each lookup is billed.
    const candidates = [...tweets.values()].sort((a, b) => engagements(b.public_metrics) - engagements(a.public_metrics));
    const authors = [...new Set(candidates.map((t) => t.author_id))].slice(0, MAX_AUTHORS);
    const posts: NichePost[] = [];
    for (const authorId of authors) {
      const timeline = await get<{ data?: Tweet[] }>(`/users/${authorId}/tweets`, {
        max_results: "20",
        exclude: "retweets,replies",
        "tweet.fields": "public_metrics,created_at",
      });
      const recent = (timeline.data ?? []).map((t) => ({ id: t.id, impressions: t.public_metrics?.impression_count ?? null, engagements: engagements(t.public_metrics) }));
      const user = users.get(authorId);
      for (const t of candidates.filter((c) => c.author_id === authorId)) {
        const m = t.public_metrics ?? {};
        const score = scoreBreakout({ id: t.id, impressions: m.impression_count ?? null, engagements: engagements(m) }, recent);
        if (!score || score.breakout < MIN_BREAKOUT) continue;
        const username = user?.username ?? authorId;
        posts.push({
          network: "twitter",
          externalId: t.id,
          url: `https://x.com/${username}/status/${t.id}`,
          authorName: user?.name ?? username,
          authorHandle: `@${username}`,
          authorUrl: `https://x.com/${username}`,
          authorKey: `twitter:${authorId}`,
          text: t.text,
          topic: matchTopic(t.text, terms) ?? (handles.some((h) => h.toLowerCase() === username.toLowerCase()) ? "Watched accounts" : null),
          postedAt: new Date(t.created_at),
          likes: m.like_count ?? 0,
          comments: m.reply_count ?? 0,
          reposts: (m.retweet_count ?? 0) + (m.quote_count ?? 0),
          impressions: m.impression_count ?? null,
          ...score,
        });
      }
    }
    return posts;
  },
};
