import "server-only";
import { db } from "@/lib/db";
import { getWorkspaceSettings, type WorkspaceSettings } from "@/lib/settings";
import { discoverProviders } from "./provider";
import { topPercents } from "./score";

// Discover shows posts from the last 30 days; older ones are pruned unless someone saved them.
const FEED_DAYS = 30;
const KEEP_DAYS = 60;

export const activeSources = () => discoverProviders().map((p) => p.id);

const hasNiche = (s: WorkspaceSettings) => s.nicheTopics.length + s.nicheKeywords.length + s.watchedAccounts.length > 0;

// Whether the feed should be fetched again before showing it: the data source changed, it was
// never fetched, or (for example data, which costs nothing) it's a day old.
export function needsRefresh(settings: WorkspaceSettings) {
  const providers = discoverProviders();
  if (settings.discoverSources !== activeSources().join(",") || !settings.discoverRefreshedAt) {
    return providers.some((p) => p.example) || hasNiche(settings);
  }
  return providers.every((p) => p.example) && Date.now() - settings.discoverRefreshedAt.getTime() > 86_400_000;
}

// Fetches the workspace's niche from every configured provider and stores the scored posts. One
// provider failing doesn't stop the others; the error shows on Discover for admins.
export async function refreshDiscover(organizationId: string) {
  const settings = await getWorkspaceSettings(organizationId);
  const started = new Date();
  const errors: string[] = [];
  const niche = { topics: settings.nicheTopics, keywords: settings.nicheKeywords, accounts: settings.watchedAccounts };
  let fetched = 0;

  for (const provider of discoverProviders()) {
    if (!provider.example && !hasNiche(settings)) continue;
    try {
      const posts = await provider.fetchNichePosts(niche);
      for (const post of posts) {
        const data = { ...post, fetchedAt: started };
        await db.discoverPost.upsert({
          where: { organizationId_source_externalId: { organizationId, source: provider.id, externalId: post.externalId } },
          create: { ...data, organizationId, source: provider.id },
          update: data,
        });
      }
      fetched += posts.length;
    } catch (err) {
      console.error("Discover", provider.id, err);
      errors.push(`${provider.label}: ${(err as Error).message.slice(0, 200)}`);
    }
  }

  // Saved posts are always kept, so a provider key that's missing for a while doesn't lose
  // teammates' saves; loadFeed hides posts from inactive sources.
  const sources = activeSources();
  await db.discoverPost.deleteMany({
    where: {
      organizationId,
      reactions: { none: { kind: "saved" } },
      OR: [{ source: { notIn: sources } }, { postedAt: { lt: new Date(started.getTime() - KEEP_DAYS * 86_400_000) } }],
    },
  });
  await db.workspaceSettings.upsert({
    where: { organizationId },
    create: { organizationId, discoverSources: sources.join(","), discoverRefreshedAt: started, discoverError: errors.join(" · ") || null },
    update: { discoverSources: sources.join(","), discoverRefreshedAt: started, discoverError: errors.join(" · ") || null },
  });
  return { fetched, errors: errors.length };
}

// The daily cron: refreshes every workspace that set a niche (or every workspace on example data).
export async function refreshAllDiscover() {
  const example = discoverProviders().some((p) => p.example);
  const workspaces = await db.workspaceSettings.findMany({ select: { organizationId: true, nicheTopics: true, nicheKeywords: true, watchedAccounts: true } });
  let refreshed = 0;
  let failed = 0;
  for (const w of workspaces) {
    if (!example && w.nicheTopics.length + w.nicheKeywords.length + w.watchedAccounts.length === 0) continue;
    try {
      await refreshDiscover(w.organizationId);
      refreshed++;
    } catch (err) {
      // One workspace's failure shouldn't stop the rest.
      console.error("Discover refresh", w.organizationId, err);
      failed++;
    }
  }
  return { refreshed, failed };
}

// The feed for one person: posts from the active sources in the last 30 days that admins haven't
// hidden, with the percentile computed across the whole workspace feed and their own saved or
// dismissed mark.
export async function loadFeed(organizationId: string, userId: string, settings: WorkspaceSettings) {
  const posts = await db.discoverPost.findMany({
    where: {
      organizationId,
      source: { in: activeSources() },
      hiddenAt: null,
      authorKey: { notIn: settings.hiddenAuthors },
      postedAt: { gte: new Date(Date.now() - FEED_DAYS * 86_400_000) },
    },
    orderBy: { breakout: "desc" },
    take: 300,
    include: { reactions: { where: { userId }, select: { kind: true } } },
  });
  const tops = topPercents(posts.map((p) => p.breakout));
  return posts.map(({ reactions, ...p }, i) => ({ ...p, topPercent: tops[i], reaction: (reactions[0]?.kind ?? null) as "saved" | "dismissed" | null }));
}

export type FeedPost = Awaited<ReturnType<typeof loadFeed>>[number];
