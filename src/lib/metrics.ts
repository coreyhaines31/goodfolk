import "server-only";
import { db } from "@/lib/db";
import { RECENT_POSTS, rankBreakouts, scoreWithHistory, type OwnPost } from "@/lib/discover/score";

// One person's numbers over a period. Analytics shows them; competitions score them. A null
// means nothing was measured (LinkedIn impressions until LinkedIn approves the app, or a
// network with no follower samples), which is different from zero.
export type PersonStats = {
  userId: string;
  name: string;
  image: string | null;
  posts: number;
  measuredPosts: number;
  impressions: number | null;
  engagements: number | null;
  followersStart: number | null;
  followersEnd: number | null;
};

export type NetworkFilter = "all" | "linkedin" | "twitter";

export async function loadStats(organizationId: string, from: Date, to: Date, network: NetworkFilter = "all"): Promise<PersonStats[]> {
  const net = network === "all" ? undefined : network;
  const [members, shares, samples] = await Promise.all([
    db.member.findMany({ where: { organizationId }, select: { user: { select: { id: true, name: true, image: true } } } }),
    db.share.findMany({
      where: { organizationId, network: net, createdAt: { gte: from, lt: to } },
      select: { userId: true, impressions: true, likes: true, comments: true, reposts: true, metricsAt: true },
    }),
    db.followerSample.findMany({
      // sampledOn is a date column, so Prisma compares only the date: lte keeps the last day's sample.
      where: { user: { members: { some: { organizationId } } }, network: net, sampledOn: { lte: to } },
      orderBy: { sampledOn: "asc" },
      select: { userId: true, network: true, followers: true, sampledOn: true },
    }),
  ]);

  return members.map(({ user }) => {
    const mine = shares.filter((s) => s.userId === user.id);
    const measured = mine.filter((s) => s.metricsAt);
    const sum = (pick: (s: (typeof mine)[number]) => number | null) => {
      const values = measured.map(pick).filter((v): v is number => v !== null);
      return values.length ? values.reduce((a, b) => a + b, 0) : null;
    };
    // Followers per network: the last sample on or before the start (or the first one after it),
    // and the last one before the end. Networks add up.
    let followersStart: number | null = null;
    let followersEnd: number | null = null;
    for (const n of new Set(samples.filter((s) => s.userId === user.id).map((s) => s.network))) {
      const series = samples.filter((s) => s.userId === user.id && s.network === n);
      const start = series.filter((s) => s.sampledOn <= from).at(-1) ?? series[0];
      const end = series.at(-1)!;
      followersStart = (followersStart ?? 0) + start.followers;
      followersEnd = (followersEnd ?? 0) + end.followers;
    }
    return {
      userId: user.id,
      name: user.name,
      image: user.image,
      posts: mine.length,
      measuredPosts: measured.length,
      impressions: sum((s) => s.impressions),
      engagements: sum((s) => (s.likes === null && s.comments === null && s.reposts === null ? null : (s.likes ?? 0) + (s.comments ?? 0) + (s.reposts ?? 0))),
      followersStart,
      followersEnd,
    };
  });
}

export const rules = {
  posts: { label: "Posts published", unit: "posts", digits: 0 },
  impressions: { label: "Impressions", unit: "impressions", digits: 0 },
  likes: { label: "Likes, comments, and reposts", unit: "engagements", digits: 0 },
  impressions_per_follower: { label: "Impressions per follower", unit: "per follower", digits: 1 },
  engagement_rate: { label: "Engagement rate", unit: "%", digits: 1 },
  follower_growth: { label: "Follower growth", unit: "followers", digits: 0 },
  follower_growth_pct: { label: "Follower growth (%)", unit: "%", digits: 1 },
} as const;

export type Rule = keyof typeof rules;

// The raw score for a rule, or null when the person has no data for it yet.
export function score(rule: Rule, s: PersonStats): number | null {
  switch (rule) {
    case "posts":
      return s.posts;
    case "impressions":
      return s.impressions;
    case "likes":
      return s.engagements;
    case "impressions_per_follower":
      return s.impressions !== null && s.followersEnd ? s.impressions / s.followersEnd : null;
    case "engagement_rate":
      return s.engagements !== null && s.impressions ? (100 * s.engagements) / s.impressions : null;
    case "follower_growth":
      return s.followersStart !== null && s.followersEnd !== null ? s.followersEnd - s.followersStart : null;
    case "follower_growth_pct":
      return s.followersStart && s.followersEnd !== null ? (100 * (s.followersEnd - s.followersStart)) / s.followersStart : null;
  }
}

export type Adjustment = { userId: string; multiplier: number; bonus: number; excluded: boolean };

export type Standing = PersonStats & { raw: number | null; score: number; rank: number; gapToNext: number | null };

// Ranks people by adjusted score: raw × multiplier + bonus. Ties share a rank. Someone with no
// data scores 0 rather than disappearing, so the board always shows the whole team.
export function rank(rule: Rule, stats: PersonStats[], adjustments: Adjustment[]): Standing[] {
  const rows = stats
    .filter((s) => !adjustments.find((a) => a.userId === s.userId)?.excluded)
    .map((s) => {
      const adj = adjustments.find((a) => a.userId === s.userId);
      const raw = score(rule, s);
      return { ...s, raw, score: (raw ?? 0) * (adj?.multiplier ?? 1) + (adj?.bonus ?? 0) };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  return rows.map((row, i) => {
    const rank = rows.findIndex((r) => r.score === row.score) + 1;
    const ahead = rows.slice(0, i).findLast((r) => r.score > row.score);
    return { ...row, rank, gapToNext: ahead ? ahead.score - row.score : null };
  });
}

export function formatScore(rule: Rule, value: number) {
  const { digits, unit } = rules[rule];
  const n = value.toLocaleString("en", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
  return unit === "%" ? `${n}%` : n;
}

// ---------- Breakouts ----------
// Breakout views look back this far: long enough to see a few breakouts, short enough to be recent.
export const BREAKOUT_DAYS = 84;

// Shares since `from` with each one's breakout score (see scoreOwnPosts), newest first: one
// person's when `userId` is set, otherwise the whole workspace's, for admins. Only current members.
export async function loadBreakouts(organizationId: string, from: Date, userId?: string) {
  const shares = await db.share.findMany({
    where: { organizationId, userId, createdAt: { gte: from }, user: { members: { some: { organizationId } } } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      userId: true,
      network: true,
      externalUrl: true,
      impressions: true,
      likes: true,
      comments: true,
      reposts: true,
      metricsAt: true,
      createdAt: true,
      post: { select: { title: true } },
      draft: { select: { title: true } },
      user: { select: { name: true, image: true } },
    },
  });
  // Posts early in the view need older posts for their usual: the latest RECENT_POSTS measured
  // shares before `from`, per person and network on screen (see scoreWithHistory).
  const series = [...new Map(shares.map((s) => [`${s.userId}:${s.network}`, s])).values()];
  const history = await Promise.all(
    series.map((s) =>
      db.share.findMany({
        where: { organizationId, userId: s.userId, network: s.network, metricsAt: { not: null }, createdAt: { lt: from } },
        orderBy: { createdAt: "desc" },
        take: RECENT_POSTS,
        select: { id: true, userId: true, network: true, impressions: true, likes: true, comments: true, reposts: true, metricsAt: true, createdAt: true },
      }),
    ),
  );
  const toPost = (s: (typeof history)[number][number]): OwnPost => ({
    id: s.id,
    userId: s.userId,
    network: s.network,
    createdAt: s.createdAt,
    measured: s.metricsAt !== null,
    impressions: s.impressions,
    engagements: (s.likes ?? 0) + (s.comments ?? 0) + (s.reposts ?? 0),
  });
  const posts = shares.map(toPost);
  const scores = scoreWithHistory(posts, history.flat().map(toPost));
  return { posts, scores, shares: shares.map((s) => ({ ...s, score: scores.get(s.id)! })) };
}

export type ScoredShare = Awaited<ReturnType<typeof loadBreakouts>>["shares"][number];

// The team breakout leaderboard and the team's best breakouts. Admins only: callers check the role.
export async function loadTeamBreakouts(organizationId: string, from: Date) {
  const [{ posts, scores, shares }, members] = await Promise.all([
    loadBreakouts(organizationId, from),
    db.member.findMany({ where: { organizationId }, select: { user: { select: { id: true, name: true, image: true } } } }),
  ]);
  const people = members.map(({ user }) => ({ userId: user.id, name: user.name, image: user.image }));
  const top = shares
    .filter((s) => s.score.kind === "scored" && s.score.isBreakout)
    .sort((a, b) => multiple(b) - multiple(a))
    .slice(0, 10);
  return { standings: rankBreakouts(people, posts, scores), top };
}

const multiple = (s: ScoredShare) => (s.score.kind === "scored" ? s.score.breakout : 0);
