// Breakout math for Discover. A post's breakout multiple is how far it beat its author's own
// normal: its impressions (when the network shares them) or engagements, divided by the author's
// median over their recent posts. So a small account's unusually good post ranks alongside big
// accounts. No imports, so `node --test` runs this file directly.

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

export function formatMultiple(breakout: number) {
  if (breakout >= 10) return `${Math.round(breakout)}x`;
  return `${(Math.floor(breakout * 10) / 10).toFixed(1).replace(/\.0$/, "")}x`;
}
