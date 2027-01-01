import "server-only";
import { linkedinRecentPosts, linkedinSearchPosts, type LinkedInPostStats } from "@/lib/treg";
import { matchTopic, watchedAccounts } from "./niche";
import type { DiscoverProvider, NichePost } from "./provider";
import { MIN_BREAKOUT, scoreBreakout } from "./score";

// LinkedIn posts through Treg (TREG_API_KEY): keyword search over the last month for the niche's
// topics and keywords, plus the recent posts of watched profiles. LinkedIn shares no impressions,
// so breakouts compare likes, comments and reposts against the author's median over their recent
// posts, read with one more Treg call per author. A refresh makes at most
// MAX_SEARCHES + MAX_WATCHED + MAX_AUTHORS calls, about $0.002 to $0.004 each.

const MAX_SEARCHES = 3;
const MAX_WATCHED = 5;
const MAX_AUTHORS = 8;
const MAX_AGE_MS = 30 * 86_400_000;

const engagements = (r: LinkedInPostStats) => (r.likes ?? 0) + (r.comments ?? 0) + (r.reposts ?? 0);
const postId = (r: LinkedInPostStats) => r.ids[0] ?? r.url ?? "";
const profileKey = (url: string) => url.replace(/^https?:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com/i, "").replace(/\/$/, "").toLowerCase();
const nameFromUrl = (url: string) =>
  decodeURIComponent(url.split("/").filter(Boolean).pop() ?? "LinkedIn member")
    .replace(/-[0-9a-f]{6,}$/i, "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

export const linkedinProvider: DiscoverProvider = {
  id: "linkedin",
  label: "LinkedIn via Treg",
  example: false,
  network: "linkedin",
  async fetchNichePosts({ topics, keywords, accounts, network }) {
    if (network && network !== "linkedin") return [];
    const terms = [...topics, ...keywords].map((t) => t.trim()).filter(Boolean);
    const candidates = new Map<string, { row: LinkedInPostStats; authorUrl: string; topic: string | null }>();
    // Recent posts per author profile, for their median.
    const history = new Map<string, LinkedInPostStats[]>();

    for (const term of terms.slice(0, MAX_SEARCHES)) {
      for (const row of await linkedinSearchPosts(term)) {
        if (!row.url || !row.authorUrl) continue;
        candidates.set(postId(row), { row, authorUrl: row.authorUrl, topic: matchTopic(row.text, terms) ?? term });
      }
    }
    for (const profile of watchedAccounts(accounts).linkedin.slice(0, MAX_WATCHED)) {
      const rows = await linkedinRecentPosts(profile, 20);
      history.set(profileKey(profile), rows);
      for (const row of rows) {
        if (row.url) candidates.set(postId(row), { row, authorUrl: profile, topic: matchTopic(row.text, terms) ?? "Watched accounts" });
      }
    }

    // Read the history of the authors behind the most engaging posts only: each read is billed.
    const ranked = [...candidates.values()].sort((a, b) => engagements(b.row) - engagements(a.row));
    const authors = [...new Set(ranked.map((c) => profileKey(c.authorUrl)))].slice(0, MAX_AUTHORS);
    for (const key of authors) {
      if (history.has(key)) continue;
      history.set(key, await linkedinRecentPosts(ranked.find((c) => profileKey(c.authorUrl) === key)!.authorUrl, 20));
    }

    const posts: NichePost[] = [];
    for (const { row, authorUrl, topic } of ranked) {
      const key = profileKey(authorUrl);
      const recent = history.get(key);
      if (!recent || !row.url) continue;
      const postedAt = row.postedAt ?? recent.find((r) => r.url === row.url)?.postedAt ?? null;
      if (!postedAt || Date.now() - postedAt.getTime() > MAX_AGE_MS) continue;
      const id = postId(row);
      const score = scoreBreakout(
        { id, impressions: null, engagements: engagements(row) },
        recent.map((r) => ({ id: r.ids.find((i) => row.ids.includes(i)) ? id : postId(r), impressions: null, engagements: engagements(r) })),
      );
      if (!score || score.breakout < MIN_BREAKOUT) continue;
      posts.push({
        network: "linkedin",
        externalId: id,
        url: row.url,
        authorName: row.authorName ?? nameFromUrl(authorUrl),
        authorHandle: null,
        authorUrl,
        authorKey: `linkedin:${key}`,
        text: row.text,
        topic,
        postedAt,
        likes: row.likes ?? 0,
        comments: row.comments ?? 0,
        reposts: row.reposts ?? 0,
        impressions: null,
        ...score,
      });
    }
    return posts;
  },
};
