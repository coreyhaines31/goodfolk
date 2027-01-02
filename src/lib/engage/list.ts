import "server-only";
import { db } from "@/lib/db";
import { watchedAccounts } from "@/lib/discover/niche";
import { loadFeed, needsRefresh, refreshDiscover } from "@/lib/discover/refresh";
import { ideaContext } from "@/lib/ideas/generator";
import { getWorkspaceSettings } from "@/lib/settings";
import { draftComments } from "./draft";
import { engageDay, interestsFrom, MAX_AGE_DAYS, selectDaily, type Candidate } from "./select";
import { fetchTargetPosts, targetsNeedFetch } from "./sources";

// Each person's engagement list for the day: built by the daily job for people active lately,
// or on their first visit. It draws on Discover's feed (the niche, watched accounts, hidden posts
// and the person's dismissals) and the targets admins add on Engage.

const HISTORY_DAYS = 14;
const ACTIVE_DAYS = 14;

export const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);

type Source = { source: string; url: string; authorName: string; authorHandle: string | null; discoverPostId: string | null; engagePostId: string | null };

const profileKey = (url: string) => url.toLowerCase().replace(/\/$/, "");

// Today's candidates for one person, with where each came from.
async function candidates(organizationId: string, userId: string, now: Date) {
  const settings = await getWorkspaceSettings(organizationId);
  const watched = watchedAccounts(settings.watchedAccounts);
  const xWatched = new Set(watched.x.map((h) => h.toLowerCase()));
  const liWatched = new Set(watched.linkedin.map(profileKey));
  const [feed, targetPosts] = await Promise.all([
    loadFeed(organizationId, userId, settings),
    db.engagePost.findMany({
      where: { organizationId, postedAt: { gte: new Date(now.getTime() - MAX_AGE_DAYS * 86_400_000) } },
      include: { target: { select: { kind: true, handle: true } } },
    }),
  ]);

  const list: Candidate[] = [];
  const sources = new Map<string, Source>();
  for (const p of feed) {
    if (p.reaction === "dismissed") continue;
    const key = `${p.network}:${p.externalId}`;
    const isWatched =
      (p.network === "twitter" && p.authorHandle && xWatched.has(p.authorHandle.replace(/^@/, "").toLowerCase())) ||
      (p.network === "linkedin" && p.authorUrl && liWatched.has(profileKey(p.authorUrl)));
    list.push({ key, network: p.network as Candidate["network"], authorKey: p.authorKey, authorName: p.authorName, text: p.text, topic: p.topic, postedAt: p.postedAt, reason: isWatched ? "watched" : "niche", breakout: p.breakout });
    sources.set(key, { source: p.source, url: p.url, authorName: p.authorName, authorHandle: p.authorHandle, discoverPostId: p.id, engagePostId: null });
  }
  for (const p of targetPosts) {
    const key = `${p.network}:${p.externalId}`;
    list.push({ key, network: p.network as Candidate["network"], authorKey: `${p.network}:${p.target.handle.toLowerCase()}`, authorName: p.authorName, text: p.text, topic: null, postedAt: p.postedAt, reason: p.target.kind === "prospect" ? "prospect" : "target", breakout: null });
    // A target's post wins over the same post in Discover: it's real and the stronger reason.
    sources.set(key, { source: p.network, url: p.url, authorName: p.authorName, authorHandle: p.authorHandle, discoverPostId: sources.get(key)?.discoverPostId ?? null, engagePostId: p.id });
  }
  return { list, sources, avoidTopics: settings.avoidTopics };
}

// Builds one person's list for a day, unless they already have one. Returns how many items it added.
export async function buildList(organizationId: string, user: { id: string; name: string }, now = new Date()) {
  const day = engageDay(now);
  const date = dayDate(day);
  if (await db.engageItem.count({ where: { organizationId, userId: user.id, day: date } })) return 0;

  const [{ list, sources, avoidTopics }, pillars, profile, history, teammates] = await Promise.all([
    candidates(organizationId, user.id, now),
    db.contentPillar.findMany({ where: { organizationId, userId: user.id }, orderBy: { position: "asc" }, select: { name: true, description: true } }),
    db.employeeProfile.findUnique({ where: { organizationId_userId: { organizationId, userId: user.id } }, select: { interests: true } }),
    db.engageItem.findMany({
      where: { organizationId, userId: user.id, day: { gte: new Date(date.getTime() - HISTORY_DAYS * 86_400_000), lt: date } },
      select: { postKey: true, status: true },
    }),
    db.engageItem.groupBy({ by: ["postKey"], where: { organizationId, day: date, userId: { not: user.id } }, _count: { _all: true } }),
  ]);
  const interests = (profile?.interests ?? "").split(/[\n,]/).map((s) => s.trim()).filter(Boolean);

  const picks = selectDaily(list, {
    now,
    day,
    userId: user.id,
    interests: interestsFrom(pillars, interests),
    acted: new Set(history.filter((h) => h.status !== "open").map((h) => h.postKey)),
    shownBefore: new Set(history.map((h) => h.postKey)),
    teammatePicks: new Map(teammates.map((t) => [t.postKey, t._count._all])),
    avoidTopics,
  });
  if (picks.length === 0) return 0;

  const [ctx, samples] = await Promise.all([
    ideaContext(organizationId, user.id, user.name),
    db.share.findMany({ where: { organizationId, userId: user.id, text: { not: null } }, orderBy: { createdAt: "desc" }, take: 3, select: { text: true } }),
  ]);
  const drafts = await draftComments(
    { ...ctx, pillars: pillars.map((p) => p.name), samples: samples.map((s) => s.text!) },
    picks.map((p) => ({
      key: p.key,
      network: p.network,
      authorName: p.authorName,
      text: p.text,
      focus: p.why.find((w) => w.startsWith("Fits "))?.slice(5) ?? null,
      seed: `${user.id}|${day}|${p.key}`,
    })),
  );

  const { count } = await db.engageItem.createMany({
    data: picks.map((p, position) => {
      const s = sources.get(p.key)!;
      const draft = drafts.get(p.key)!;
      return {
        organizationId,
        userId: user.id,
        day: date,
        postKey: p.key,
        reason: p.reason,
        why: p.why.join(" · ") || null,
        network: p.network,
        text: p.text,
        postedAt: p.postedAt,
        ...s,
        draft: draft.text,
        comment: draft.text,
        generator: draft.generator,
        position,
      };
    }),
    skipDuplicates: true,
  });
  return count;
}

// Gets the workspace's sources ready (Discover on first use, targets once a day), then builds the
// person's list if today's is missing. Used on visit; the daily job does the same ahead of time.
export async function ensureTodayList(organizationId: string, user: { id: string; name: string }) {
  const settings = await getWorkspaceSettings(organizationId);
  if (needsRefresh(settings)) await refreshDiscover(organizationId);
  const targets = await db.engageTarget.findMany({ where: { organizationId } });
  if (targetsNeedFetch(targets)) await fetchTargetPosts(organizationId);
  await buildList(organizationId, user);
}

export async function loadList(organizationId: string, userId: string, now = new Date()) {
  const day = engageDay(now);
  const items = await db.engageItem.findMany({ where: { organizationId, userId, day: dayDate(day) }, orderBy: { position: "asc" } });
  return { day, items };
}

// The daily job: reads each workspace's targets, then prepares today's list for everyone who
// used goodfolk in the last two weeks. Others get theirs on their first visit.
export async function refreshAllEngage() {
  const now = new Date();
  const active = new Date(now.getTime() - ACTIVE_DAYS * 86_400_000);
  const workspaces = await db.organization.findMany({
    select: {
      id: true,
      members: {
        where: { user: { sessions: { some: { updatedAt: { gte: active } } } } },
        orderBy: { createdAt: "asc" },
        select: { user: { select: { id: true, name: true } } },
      },
    },
  });
  let lists = 0;
  let failed = 0;
  for (const w of workspaces) {
    if (w.members.length === 0) continue;
    try {
      const settings = await getWorkspaceSettings(w.id);
      if (needsRefresh(settings)) await refreshDiscover(w.id);
      const targets = await db.engageTarget.findMany({ where: { organizationId: w.id } });
      if (targetsNeedFetch(targets, now.getTime())) await fetchTargetPosts(w.id);
    } catch (err) {
      console.error("Engage sources", w.id, err);
    }
    for (const { user } of w.members) {
      try {
        if (await buildList(w.id, user, now)) lists++;
      } catch (err) {
        // One person's failure shouldn't stop the rest.
        console.error("Engage list", w.id, user.id, err);
        failed++;
      }
    }
  }
  return { lists, failed };
}
