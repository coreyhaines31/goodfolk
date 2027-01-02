import "server-only";
import { db } from "@/lib/db";
import { profileKey, watchedAccounts } from "@/lib/discover/niche";
import { loadFeed, needsRefresh, refreshDiscover } from "@/lib/discover/refresh";
import { ideaContext } from "@/lib/ideas/generator";
import { getWorkspaceSettings } from "@/lib/settings";
import { draftComments } from "./draft";
import { engageDay, interestsFrom, MAX_AGE_DAYS, selectDaily, type Candidate } from "./select";
import { fetchTargetPosts, targetsNeedFetch } from "./sources";
import { safePostUrl, watchedMatcher } from "./targets";

// Each person's engagement list for the day: built by the daily job for people active lately,
// or on their first visit. It draws on Discover's feed (the niche, watched accounts, hidden posts
// and authors, and the person's dismissals) and the targets admins add on Engage.

const HISTORY_DAYS = 14;
const ACTIVE_DAYS = 14;
// The daily job stops starting new lists after this long, under the route's 300-second limit
// (one list can take up to 45 seconds of AI). Anyone it doesn't reach gets theirs on first visit.
const JOB_BUDGET_MS = 230_000;
// Workspaces prepared at once. Within a workspace people go one at a time, so each list sees
// what teammates already got and the team spreads out.
const PARALLEL_WORKSPACES = 3;

export const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);

type Source = { source: string; url: string; authorName: string; authorHandle: string | null; discoverPostId: string | null; engagePostId: string | null };

// Today's candidates for one person, with where each came from and what Discover hides from them.
async function candidates(organizationId: string, userId: string, now: Date) {
  const settings = await getWorkspaceSettings(organizationId);
  const isWatched = watchedMatcher(watchedAccounts(settings.watchedAccounts));
  const [feed, targetPosts, blockedPosts] = await Promise.all([
    loadFeed(organizationId, userId, settings),
    db.engagePost.findMany({
      where: { organizationId, postedAt: { gte: new Date(now.getTime() - MAX_AGE_DAYS * 86_400_000) } },
      include: { target: { select: { kind: true, handle: true } } },
    }),
    // Posts admins hid and posts this person dismissed, so the same post from a target stays out too.
    db.discoverPost.findMany({
      where: { organizationId, OR: [{ hiddenAt: { not: null } }, { reactions: { some: { userId, kind: "dismissed" } } }] },
      select: { network: true, externalId: true },
    }),
  ]);

  const list: Candidate[] = [];
  const sources = new Map<string, Source>();
  for (const p of feed) {
    if (p.reaction === "dismissed") continue;
    // Example posts are never linked; real ones only when the link is safe to open.
    const url = p.source === "sample" ? p.url : safePostUrl(p.url, p.network);
    if (!url) continue;
    const key = `${p.network}:${p.externalId}`;
    const reason = isWatched(p.network, p.authorHandle, p.authorUrl) ? "watched" : "niche";
    list.push({ key, network: p.network as Candidate["network"], authorKey: p.authorKey, authorName: p.authorName, text: p.text, topic: p.topic, postedAt: p.postedAt, reason, breakout: p.breakout });
    sources.set(key, { source: p.source, url, authorName: p.authorName, authorHandle: p.authorHandle, discoverPostId: p.id, engagePostId: null });
  }
  for (const p of targetPosts) {
    const url = safePostUrl(p.url, p.network);
    if (!url) continue;
    const key = `${p.network}:${p.externalId}`;
    // The same key Discover uses ("twitter:<user id>" stored with the post, "linkedin:/in/..."), so
    // hiding an author in Discover and the two-per-author cap cover target posts, even after
    // Discover prunes that author's posts.
    const authorKey =
      p.network === "linkedin" ? `linkedin:${profileKey(p.target.handle)}` : (p.authorKey ?? `twitter:${p.target.handle.toLowerCase()}`);
    list.push({ key, network: p.network as Candidate["network"], authorKey, authorName: p.authorName, text: p.text, topic: null, postedAt: p.postedAt, reason: p.target.kind === "prospect" ? "prospect" : "target", breakout: null });
    // A target's post wins over the same post in Discover: it's real and the stronger reason.
    sources.set(key, { source: p.network, url, authorName: p.authorName, authorHandle: p.authorHandle, discoverPostId: sources.get(key)?.discoverPostId ?? null, engagePostId: p.id });
  }
  return {
    list,
    sources,
    avoidTopics: settings.avoidTopics,
    blocked: new Set(blockedPosts.map((p) => `${p.network}:${p.externalId}`)),
    hiddenAuthors: new Set(settings.hiddenAuthors),
  };
}

// Builds one person's list for a day, unless they already have one. Returns how many items it added.
export async function buildList(organizationId: string, user: { id: string; name: string }, now = new Date()) {
  const day = engageDay(now);
  const date = dayDate(day);
  if (await db.engageItem.count({ where: { organizationId, userId: user.id, day: date } })) return 0;

  const [{ list, sources, avoidTopics, blocked, hiddenAuthors }, pillars, profile, history, teammates] = await Promise.all([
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
    blocked,
    hiddenAuthors,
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
  const data = picks.map((p, position) => {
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
      ...sources.get(p.key)!,
      draft: draft.text,
      comment: draft.text,
      generator: draft.generator,
      position,
    };
  });

  // A visit and the daily job (or two tabs) can build the same list at once. A transaction-scoped
  // advisory lock per workspace, person and day lets one of them save; the other finds the list
  // already there and adds nothing, so a list never grows past the daily limit.
  const lock = `engage:${organizationId}:${user.id}:${day}`;
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lock}))`;
      if (await tx.engageItem.count({ where: { organizationId, userId: user.id, day: date } })) return 0;
      const { count } = await tx.engageItem.createMany({ data, skipDuplicates: true });
      return count;
    },
    // Waiting on another build's lock, or a slow database, shouldn't fail the insert.
    { maxWait: 15_000, timeout: 30_000 },
  );
}

// Gets the workspace's sources ready: Discover on first use, due targets. A failure there is
// logged and skipped, so the list still builds from the posts already stored.
async function prepareSources(organizationId: string, now = Date.now()) {
  try {
    const settings = await getWorkspaceSettings(organizationId);
    if (needsRefresh(settings)) await refreshDiscover(organizationId);
  } catch (err) {
    console.error("Engage: Discover refresh failed; using stored posts", organizationId, err);
  }
  try {
    const targets = await db.engageTarget.findMany({ where: { organizationId }, select: { network: true, fetchedAt: true } });
    if (targetsNeedFetch(targets, now)) await fetchTargetPosts(organizationId);
  } catch (err) {
    console.error("Engage: reading targets failed; using stored posts", organizationId, err);
  }
}

// Prepares the sources, then builds the person's list if today's is missing. Used on visit; the
// daily job does the same ahead of time.
export async function ensureTodayList(organizationId: string, user: { id: string; name: string }) {
  await prepareSources(organizationId);
  await buildList(organizationId, user);
}

export async function loadList(organizationId: string, userId: string, now = new Date()) {
  const day = engageDay(now);
  const items = await db.engageItem.findMany({ where: { organizationId, userId, day: dayDate(day) }, orderBy: { position: "asc" } });
  return { day, items };
}

// The daily job: reads each workspace's due targets, then prepares today's list for everyone who
// used goodfolk in the last two weeks, a few workspaces at a time, until its time budget runs out.
// People it doesn't reach (deferred) get their list on their first visit.
export async function refreshAllEngage() {
  const started = Date.now();
  const now = new Date(started);
  const overBudget = () => Date.now() - started > JOB_BUDGET_MS;
  const active = new Date(started - ACTIVE_DAYS * 86_400_000);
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
  let deferred = 0;

  async function prepare(w: (typeof workspaces)[number]) {
    // Reading sources can take a while too; don't start it past the budget.
    if (overBudget()) {
      deferred += w.members.length;
      return;
    }
    await prepareSources(w.id, started);
    for (const [i, { user }] of w.members.entries()) {
      if (overBudget()) {
        deferred += w.members.length - i;
        return;
      }
      try {
        if (await buildList(w.id, user, now)) lists++;
      } catch (err) {
        // One person's failure shouldn't stop the rest.
        console.error("Engage list", w.id, user.id, err);
        failed++;
      }
    }
  }

  const queue = workspaces.filter((w) => w.members.length > 0);
  for (let i = 0; i < queue.length; i += PARALLEL_WORKSPACES) {
    if (overBudget()) {
      deferred += queue.slice(i).reduce((n, w) => n + w.members.length, 0);
      break;
    }
    await Promise.all(queue.slice(i, i + PARALLEL_WORKSPACES).map(prepare));
  }
  return { lists, failed, deferred };
}
