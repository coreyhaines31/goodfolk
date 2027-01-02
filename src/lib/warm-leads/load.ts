import "server-only";
import { db } from "@/lib/db";
import { engagementTime, inRange, type EngagementKind, type EngagementRecord } from "./report";
import { weekEnd } from "./week";

// Every read is scoped to one workspace. Pass userId to limit it to that teammate's own posts:
// members only ever see engagers on their own posts; admins see the whole team. Drafts are
// private, so a post made from one is titled by its draft only for its author (viewerId).

export async function loadWeek(organizationId: string, start: Date, viewerId: string, userId?: string): Promise<EngagementRecord[]> {
  const end = weekEnd(start);
  const query = {
    where: {
      organizationId,
      share: { organizationId, ...(userId && { userId }) },
      OR: [{ engagedAt: { gte: start, lt: end } }, { engagedAt: null, firstSeenAt: { gte: start, lt: end } }],
    },
    include: {
      share: {
        select: {
          id: true,
          userId: true,
          externalUrl: true,
          text: true,
          user: { select: { name: true } },
          post: { select: { title: true } },
          draft: { select: { title: true } },
        },
      },
    },
  };
  // Likes and reposts (one per person) and replies, comments and quotes (one per text).
  const [reactions, texts] = await Promise.all([db.engagement.findMany(query), db.engagerText.findMany(query)]);
  return [...reactions, ...texts]
    .map((e) => {
      const { at, timeKnown } = engagementTime(e);
      const s = e.share;
      return {
        id: e.id,
        network: e.network,
        kind: e.kind as EngagementKind,
        engagerKey: e.engagerKey,
        engagerName: e.engagerName,
        engagerHandle: e.engagerHandle,
        engagerUrl: e.engagerUrl,
        engagerHeadline: e.engagerHeadline,
        commentText: e.commentText,
        at,
        timeKnown,
        teammateId: s.userId,
        teammateName: s.user.name,
        shareId: s.id,
        postTitle: s.post?.title ?? (s.userId === viewerId ? (s.draft?.title ?? s.text?.slice(0, 80) ?? "Your post") : "Teammate's post"),
        postUrl: s.externalUrl,
      };
    })
    .filter((r) => inRange(r.at, start, end));
}

// What the page needs to be honest about coverage: when engagers were last read, what those reads
// missed, and how many of the week's posts goodfolk can't read at all ("Open in" shares have no
// post ID to look up).
export async function loadCoverage(organizationId: string, start: Date, userId?: string) {
  const end = weekEnd(start);
  const share = { organizationId, ...(userId && { userId }) };
  const [syncs, unreadable] = await Promise.all([
    db.engagerSync.findMany({
      where: { organizationId, share, syncedAt: { gte: new Date(Date.now() - 8 * 86_400_000) } },
      orderBy: { syncedAt: "desc" },
      select: { syncedAt: true, note: true, error: true, source: true, share: { select: { user: { select: { name: true } } } } },
    }),
    db.share.count({ where: { ...share, externalId: null, createdAt: { gte: start, lt: end } } }),
  ]);
  // Each distinct message once, with the teammates whose posts it applies to.
  const group = (pick: (s: (typeof syncs)[number]) => string | null) => {
    const byMessage = new Map<string, Set<string>>();
    for (const s of syncs) {
      const message = pick(s);
      if (message) byMessage.set(message, (byMessage.get(message) ?? new Set()).add(s.share.user.name));
    }
    return [...byMessage].map(([message, names]) => ({ message, teammates: [...names].sort() }));
  };
  return {
    lastSyncedAt: syncs[0]?.syncedAt ?? null,
    notes: group((s) => s.note),
    errors: group((s) => s.error && `${s.source === "x" ? "X" : "LinkedIn"}: ${s.error}`),
    unreadable,
  };
}
