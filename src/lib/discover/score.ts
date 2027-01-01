// Breakout math for Discover and for Analytics (teammates' own posts). A post's breakout multiple
// is how far it beat its author's own normal: its impressions (when the network shares them) or
// engagements, divided by the author's median over their recent posts. So a small account's
// unusually good post ranks alongside big accounts. No imports, so `node --test` runs this file directly.

export type Measured = { id?: string; impressions: number | null; engagements: number };
export type Breakout = { metric: "impressions" | "engagements"; authorMedian: number; breakout: number };

// Fewer recent posts than this says too little about an author's normal.
export const MIN_RECENT_POSTS = 3;
// The feed keeps posts that did at least this much better than usual.
export const MIN_BREAKOUT = 1.5;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Scores one post against the author's recent posts (the post itself is left out of the median).
// Impressions are used only when this post and enough recent ones have them; otherwise engagements.
// Returns null when there isn't enough history to know the author's normal.
export function scoreBreakout(post: Measured, recent: Measured[]): Breakout | null {
  const others = recent.filter((r) => !post.id || r.id !== post.id);
  const withImpressions = others.filter((r) => r.impressions !== null);
  const useImpressions = post.impressions !== null && withImpressions.length >= MIN_RECENT_POSTS;
  const pool = useImpressions ? withImpressions.map((r) => r.impressions!) : others.map((r) => r.engagements);
  if (pool.length < MIN_RECENT_POSTS) return null;
  // A median of zero would make every post infinitely good; treat it as one.
  const authorMedian = Math.max(1, median(pool)!);
  const value = useImpressions ? post.impressions! : post.engagements;
  return { metric: useImpressions ? "impressions" : "engagements", authorMedian, breakout: value / authorMedian };
}

// "Top N%" for each post, computed within the feed: the share of posts that scored at least as
// high. Ties share the better rank. The best post of 20 is in the top 5%.
export function topPercents(breakouts: number[]): number[] {
  const n = breakouts.length;
  return breakouts.map((b) => {
    const rank = breakouts.filter((other) => other > b).length + 1;
    return Math.max(1, Math.ceil((rank / n) * 100));
  });
}

// ---------- Teammates' own posts (Analytics) ----------
// The same math, applied to each teammate's shares: every measured post is scored against that
// person's own recent measured posts on the same network, so an X post is compared with their X
// posts (on impressions) and a LinkedIn post with their LinkedIn posts (on likes, comments and
// reposts, until LinkedIn shares impressions).

// A post at this multiple or more is a breakout.
export const BREAKOUT_AT = 2;
// A person's "recent posts" around a post: this many measured posts on that network, nearest in
// time (the latest ones for a new post). Taking neighbors rather than always the latest keeps an
// older post from turning into a breakout just because the person's numbers dropped later.
export const RECENT_POSTS = 20;

// `measured` is false when goodfolk has no numbers for the post (composer shares, or not synced yet).
export type OwnPost = { id: string; userId: string; network: string; createdAt: Date; measured: boolean; impressions: number | null; engagements: number };
export type PostScore = { kind: "not_measured" } | { kind: "too_little_history" } | ({ kind: "scored"; isBreakout: boolean } & Breakout);

export function scoreOwnPosts(posts: OwnPost[]): Map<string, PostScore> {
  const series = new Map<string, OwnPost[]>();
  for (const p of [...posts].filter((p) => p.measured).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const key = `${p.userId}:${p.network}`;
    series.set(key, [...(series.get(key) ?? []), p]);
  }
  return new Map(
    posts.map((p): [string, PostScore] => {
      if (!p.measured) return [p.id, { kind: "not_measured" }];
      const all = series.get(`${p.userId}:${p.network}`)!;
      const i = all.indexOf(p);
      const start = Math.max(0, Math.min(i - RECENT_POSTS / 2, all.length - RECENT_POSTS));
      const score = scoreBreakout(p, all.slice(start, start + RECENT_POSTS));
      return [p.id, score ? { kind: "scored", isBreakout: score.breakout >= BREAKOUT_AT, ...score } : { kind: "too_little_history" }];
    }),
  );
}

// Scores `posts` (the ones on screen) with `history`, older posts from before the view, in their
// baselines, so the earliest posts on screen get a full usual. Only `posts` get a score. The
// latest RECENT_POSTS measured posts per person and network before the view are all the history
// any post on screen can reach.
export function scoreWithHistory(posts: OwnPost[], history: OwnPost[]): Map<string, PostScore> {
  const scores = scoreOwnPosts([...history, ...posts]);
  return new Map(posts.map((p) => [p.id, scores.get(p.id)!]));
}

export type BreakoutStanding<P> = P & { breakouts: number; scoredPosts: number; best: number | null; rank: number };

// Ranks people by how many breakouts they had, so a small account's great posts count as much
// as a big account's. People with the same count share a rank; the better best post lists first.
export function rankBreakouts<P extends { userId: string; name: string }>(people: P[], posts: OwnPost[], scores: Map<string, PostScore>): BreakoutStanding<P>[] {
  const rows = people
    .map((person) => {
      const mine = posts.map((p) => (p.userId === person.userId ? scores.get(p.id) : undefined)).filter((s) => s?.kind === "scored");
      return {
        ...person,
        breakouts: mine.filter((s) => s.isBreakout).length,
        scoredPosts: mine.length,
        best: mine.length ? Math.max(...mine.map((s) => s.breakout)) : null,
      };
    })
    .sort((a, b) => b.breakouts - a.breakouts || (b.best ?? 0) - (a.best ?? 0) || a.name.localeCompare(b.name));
  return rows.map((row) => ({ ...row, rank: rows.findIndex((r) => r.breakouts === row.breakouts) + 1 }));
}

export function formatMultiple(breakout: number) {
  if (breakout >= 10) return `${Math.round(breakout)}x`;
  return `${(Math.floor(breakout * 10) / 10).toFixed(1).replace(/\.0$/, "")}x`;
}
