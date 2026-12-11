import "server-only";
import { db } from "@/lib/db";
import { loadStats, rank, type NetworkFilter, type Rule } from "@/lib/metrics";

// A competition in the caller's workspace with its standings. Another workspace's ID reads as missing.
export async function loadCompetition(organizationId: string, id: string) {
  const competition = await db.competition.findFirst({ where: { id, organizationId }, include: { adjustments: true } });
  if (!competition) return null;
  const to = new Date(Math.min(Date.now(), competition.endsAt.getTime()));
  const stats = competition.startsAt > new Date() ? [] : await loadStats(organizationId, competition.startsAt, to, competition.network as NetworkFilter);
  return { competition, people: stats, standings: rank(competition.rule as Rule, stats, competition.adjustments) };
}

export async function currentCompetitionId(organizationId: string) {
  const now = new Date();
  const current = await db.competition.findFirst({
    where: { organizationId, startsAt: { lte: now }, endsAt: { gt: now } },
    orderBy: { endsAt: "asc" },
    select: { id: true },
  });
  return current?.id ?? null;
}

// Rules that need impressions count X only, because LinkedIn hasn't approved goodfolk yet.
export const usesImpressions = (rule: string) => ["impressions", "impressions_per_follower", "engagement_rate"].includes(rule);
