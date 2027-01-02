import "server-only";
import { db } from "@/lib/db";
import { engagerSources } from "./provider";
import { dedupeFound } from "./report";

// The daily warm-leads job (/api/cron/warm-leads): for posts goodfolk published in the last two
// weeks, reads who engaged from each configured source and stores them. Read-only toward the
// networks. A post read in the last hour is skipped, so "Check now" can't run up the X or Treg bill.
const WINDOW_DAYS = 14;
const MAX_SHARES = 200;
const MIN_GAP_MS = 60 * 60_000;

export async function syncWarmLeads({ organizationId, now = new Date() }: { organizationId?: string; now?: Date } = {}) {
  const ready = engagerSources.filter((s) => s.status().ready);
  const result = { posts: 0, found: 0, errors: 0, skipped: ready.length === 0 ? "no engager sources configured" : null };
  if (ready.length === 0) return result;

  const shares = await db.share.findMany({
    where: {
      ...(organizationId && { organizationId }),
      externalId: { not: null },
      network: { in: ready.map((s) => s.network) },
      createdAt: { gte: new Date(now.getTime() - WINDOW_DAYS * 86_400_000) },
      OR: [{ engagerSync: null }, { engagerSync: { syncedAt: { lt: new Date(now.getTime() - MIN_GAP_MS) } } }],
    },
    orderBy: { createdAt: "desc" },
    take: MAX_SHARES,
    select: { id: true, organizationId: true, network: true, externalId: true, user: { select: { id: true, linkedinUrl: true } } },
  });

  for (const share of shares) {
    const source = ready.find((s) => s.network === share.network)!;
    const sync = { organizationId: share.organizationId, source: source.id, syncedAt: now };
    try {
      const { found, note } = await source.fetchEngagers({ ...share, externalId: share.externalId! });
      for (const f of dedupeFound(found)) {
        const person = { engagerName: f.engagerName, engagerHandle: f.engagerHandle, engagerUrl: f.engagerUrl, engagerHeadline: f.engagerHeadline };
        await db.engagement.upsert({
          where: { shareId_kind_engagerKey: { shareId: share.id, kind: f.kind, engagerKey: f.engagerKey } },
          create: {
            ...person,
            organizationId: share.organizationId,
            shareId: share.id,
            network: share.network,
            source: source.id,
            kind: f.kind,
            engagerKey: f.engagerKey,
            commentText: f.commentText,
            engagedAt: f.engagedAt,
            firstSeenAt: now,
            lastSeenAt: now,
          },
          // Keep the date and text from earlier reads when this one has none.
          update: { ...person, lastSeenAt: now, ...(f.engagedAt && { engagedAt: f.engagedAt }), ...(f.commentText && { commentText: f.commentText }) },
        });
      }
      await db.engagerSync.upsert({ where: { shareId: share.id }, create: { ...sync, shareId: share.id, note, error: null }, update: { ...sync, note, error: null } });
      result.posts++;
      result.found += found.length;
    } catch (err) {
      console.error("Warm leads", source.id, share.id, err);
      const error = (err as Error).message.slice(0, 500);
      await db.engagerSync.upsert({ where: { shareId: share.id }, create: { ...sync, shareId: share.id, error }, update: { ...sync, error } });
      result.errors++;
    }
  }
  return result;
}
