import "server-only";
import { db } from "@/lib/db";
import { engagerSources } from "./provider";
import { pickShares, RateLimited } from "./queue";
import { splitFound } from "./report";

// The daily warm-leads job (/api/cron/warm-leads): for posts goodfolk published in the last two
// weeks, reads who engaged from each configured source and stores them. Read-only toward the
// networks. Each post is claimed before it's read, and a post read in the last hour can't be
// claimed, so the cron and "Check now" never read (or pay for) the same post twice at once.
const WINDOW_DAYS = 14;
const MAX_SHARES = 200;
const MIN_GAP_MS = 60 * 60_000;
const DEFAULT_BUDGET_MS = 240_000;

// Marks the post as being read now, unless it was read in the last hour. The conditional update
// and the primary key on EngagerSync make this atomic: of two runs racing, only one gets the post.
async function claim(share: { id: string; organizationId: string }, source: string, now: Date) {
  const cutoff = new Date(now.getTime() - MIN_GAP_MS);
  const { count } = await db.engagerSync.updateMany({ where: { shareId: share.id, syncedAt: { lt: cutoff } }, data: { syncedAt: now, source } });
  if (count === 1) return true;
  try {
    await db.engagerSync.create({ data: { shareId: share.id, organizationId: share.organizationId, source, syncedAt: now } });
    return true;
  } catch (err) {
    // P2002: the row exists, so another run read this post within the hour or is reading it now.
    if ((err as { code?: string }).code === "P2002") return false;
    throw err;
  }
}

// Hands the post back after a rate limit, so the next run reads it.
function release(shareId: string, now: Date, previous: Date | null) {
  return previous
    ? db.engagerSync.updateMany({ where: { shareId, syncedAt: now }, data: { syncedAt: previous } })
    : db.engagerSync.deleteMany({ where: { shareId, syncedAt: now, note: null, error: null } });
}

// budgetMs keeps the run inside the platform's time limit (the cron route allows 300 seconds): once
// it's spent, the job stops before claiming another post. Posts are claimed one at a time, right
// before they're read, so the ones it didn't get to stay unclaimed for the next run.
export async function syncWarmLeads({ organizationId, now = new Date(), budgetMs = DEFAULT_BUDGET_MS }: { organizationId?: string; now?: Date; budgetMs?: number } = {}) {
  const deadline = Date.now() + budgetMs;
  const ready = engagerSources.filter((s) => s.status().ready);
  const result = {
    posts: 0,
    found: 0,
    errors: 0,
    // Posts left for the next run because the time budget ran out.
    leftForNextRun: 0,
    rateLimited: [] as string[],
    skipped: ready.length === 0 ? "no engager sources configured" : null,
  };
  if (ready.length === 0) return result;

  const candidates = await db.share.findMany({
    where: {
      ...(organizationId && { organizationId }),
      externalId: { not: null },
      network: { in: ready.map((s) => s.network) },
      createdAt: { gte: new Date(now.getTime() - WINDOW_DAYS * 86_400_000) },
      OR: [{ engagerSync: null }, { engagerSync: { syncedAt: { lt: new Date(now.getTime() - MIN_GAP_MS) } } }],
    },
    select: {
      id: true,
      organizationId: true,
      network: true,
      externalId: true,
      createdAt: true,
      engagerSync: { select: { syncedAt: true } },
      user: { select: { id: true, linkedinUrl: true } },
    },
  });
  const shares = pickShares(
    candidates.map((c) => ({ ...c, syncedAt: c.engagerSync?.syncedAt ?? null })),
    MAX_SHARES,
  );

  for (const [i, share] of shares.entries()) {
    if (Date.now() > deadline) {
      result.leftForNextRun = shares.length - i;
      break;
    }
    const source = ready.find((s) => s.network === share.network)!;
    if (result.rateLimited.includes(source.id) || !(await claim(share, source.id, now))) continue;
    const sync = { organizationId: share.organizationId, source: source.id, syncedAt: now };
    try {
      const { found, note } = await source.fetchEngagers({ ...share, externalId: share.externalId! });
      const { texts, reactions } = splitFound(found);
      const person = (f: (typeof found)[number]) => ({ engagerName: f.engagerName, engagerHandle: f.engagerHandle, engagerUrl: f.engagerUrl, engagerHeadline: f.engagerHeadline });
      const base = { organizationId: share.organizationId, shareId: share.id, network: share.network, source: source.id };
      for (const f of reactions) {
        await db.engagement.upsert({
          where: { shareId_kind_engagerKey: { shareId: share.id, kind: f.kind, engagerKey: f.engagerKey } },
          create: { ...person(f), ...base, kind: f.kind, engagerKey: f.engagerKey, engagedAt: f.engagedAt, firstSeenAt: now, lastSeenAt: now },
          // Keep the date from earlier reads when this one has none.
          update: { ...person(f), lastSeenAt: now, ...(f.engagedAt && { engagedAt: f.engagedAt }) },
        });
      }
      for (const t of texts) {
        await db.engagerText.upsert({
          where: { shareId_externalId: { shareId: share.id, externalId: t.externalId } },
          create: { ...person(t), ...base, kind: t.kind, externalId: t.externalId, engagerKey: t.engagerKey, commentText: t.commentText, engagedAt: t.engagedAt, firstSeenAt: now, lastSeenAt: now },
          update: { ...person(t), commentText: t.commentText, lastSeenAt: now, ...(t.engagedAt && { engagedAt: t.engagedAt }) },
        });
      }
      // Replies and quotes stored the old way (one per person and kind, in Engagement) are now
      // individual rows, so drop the old row for anyone this read found individually.
      if (texts.length) {
        await db.engagement.deleteMany({
          where: { shareId: share.id, commentText: { not: null }, OR: texts.map((t) => ({ kind: t.kind, engagerKey: t.engagerKey })) },
        });
      }
      await db.engagerSync.upsert({ where: { shareId: share.id }, create: { ...sync, shareId: share.id, note, error: null }, update: { ...sync, note, error: null } });
      result.posts++;
      result.found += texts.length + reactions.length;
    } catch (err) {
      if (err instanceof RateLimited) {
        // Stop asking this source until the next run; the post stays unread so it's retried then.
        console.warn("Warm leads rate limited", source.id, err.message);
        result.rateLimited.push(source.id);
        await release(share.id, now, share.syncedAt);
        continue;
      }
      console.error("Warm leads", source.id, share.id, err);
      const error = (err as Error).message.slice(0, 500);
      // The last read's note no longer describes this post.
      await db.engagerSync.upsert({ where: { shareId: share.id }, create: { ...sync, shareId: share.id, error, note: null }, update: { ...sync, error, note: null } });
      result.errors++;
    }
  }
  return result;
}
