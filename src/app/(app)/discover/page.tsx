import Link from "next/link";
import { Compass, FlaskConical, Settings2, TriangleAlert } from "lucide-react";
import { NetworkIcon } from "@/components/network-icon";
import { PageBody, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { getMember } from "@/lib/auth";
import { discoverProviders } from "@/lib/discover/provider";
import { loadFeed, needsRefresh, refreshDiscover, type FeedPost } from "@/lib/discover/refresh";
import { formatMultiple } from "@/lib/discover/score";
import { initials, timeAgo } from "@/lib/format";
import { networks, type Network } from "@/lib/networks";
import { getWorkspaceSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { CardActions, RefreshButton } from "./card-actions";

type Filters = { network?: Network; topic?: string; view?: "saved"; sort?: "new" };

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

function href(current: Filters, change: Partial<Filters>) {
  const next = { ...current, ...change };
  const params = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]);
  return `/discover${params.size ? `?${params}` : ""}`;
}

export default async function DiscoverPage({ searchParams }: PageProps<"/discover">) {
  const { user, organizationId, isAdmin } = await getMember();
  let settings = await getWorkspaceSettings(organizationId);
  // First visit, or the data source changed: fetch before showing. After that the daily job keeps it fresh.
  if (needsRefresh(settings)) {
    await refreshDiscover(organizationId);
    settings = await getWorkspaceSettings(organizationId);
  }

  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const filters: Filters = {
    network: (["linkedin", "twitter"] as const).find((n) => n === one(params.network)),
    topic: one(params.topic) || undefined,
    view: one(params.view) === "saved" ? "saved" : undefined,
    sort: one(params.sort) === "new" ? "new" : undefined,
  };

  const providers = discoverProviders();
  const example = providers.some((p) => p.example);
  const nicheSet = settings.nicheTopics.length + settings.nicheKeywords.length + settings.watchedAccounts.length > 0;
  const feed = await loadFeed(organizationId, user.id, settings);
  const topics = [...new Set(feed.map((p) => p.topic).filter(Boolean) as string[])].sort();
  const shown = feed
    .filter((p) => (filters.view === "saved" ? p.reaction === "saved" : p.reaction !== "dismissed"))
    .filter((p) => !filters.network || p.network === filters.network)
    .filter((p) => !filters.topic || p.topic === filters.topic)
    .sort((a, b) => (filters.sort === "new" ? b.postedAt.getTime() - a.postedAt.getTime() : b.breakout - a.breakout));
  const dismissed = feed.filter((p) => p.reaction === "dismissed").length;

  return (
    <>
      <PageHeader
        title="Discover"
        description="Posts in your niche doing far better than their author's usual. Riff on one in your own words."
        actions={
          isAdmin && (
            <>
              <RefreshButton />
              <Button size="sm" variant="outline" render={<Link href="/settings#niche" />} nativeButton={false}>
                <Settings2 />
                Edit niche
              </Button>
            </>
          )
        }
      />
      <PageBody>
        {example && (
          <Alert className="border-caution/60">
            <FlaskConical />
            <AlertTitle>You&apos;re looking at example data</AlertTitle>
            <AlertDescription>
              These posts and people are made up, so you can see how Discover works.{" "}
              {isAdmin
                ? "Add X_BEARER_TOKEN for X or TREG_API_KEY for LinkedIn to show real posts from your niche."
                : "Your admin can connect a source to show real posts from your niche."}
            </AlertDescription>
          </Alert>
        )}
        {isAdmin && settings.discoverError && (
          <Alert variant="destructive">
            <TriangleAlert />
            <AlertTitle>Part of the last refresh failed</AlertTitle>
            <AlertDescription>{settings.discoverError}</AlertDescription>
          </Alert>
        )}

        {!example && !nicheSet ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Compass />
              </EmptyMedia>
              <EmptyTitle>No niche set yet</EmptyTitle>
              <EmptyDescription>
                {isAdmin
                  ? "Add a few topics, keywords or accounts to follow, and Discover finds the posts breaking out in your market."
                  : "Once an admin sets your company's niche, the posts breaking out in it show up here."}
              </EmptyDescription>
            </EmptyHeader>
            {isAdmin && (
              <EmptyContent>
                <Button render={<Link href="/settings#niche" />} nativeButton={false}>
                  Set the niche
                </Button>
              </EmptyContent>
            )}
          </Empty>
        ) : (
          <>
            <FilterBar filters={filters} topics={topics} />
            {shown.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyTitle>{filters.view === "saved" ? "Nothing saved yet" : "No posts match"}</EmptyTitle>
                  <EmptyDescription>
                    {filters.view === "saved"
                      ? "Save posts you want to come back to, and they'll wait here."
                      : feed.length === 0
                        ? "Nothing in your niche broke out recently. Check back tomorrow."
                        : "Try another network or topic."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              shown.map((post) => <DiscoverCard key={post.id} post={post} isAdmin={isAdmin} />)
            )}
            {dismissed > 0 && filters.view !== "saved" && (
              <p className="text-center text-xs text-muted-foreground">
                {dismissed} dismissed {dismissed === 1 ? "post is" : "posts are"} hidden for you.
              </p>
            )}
            {settings.discoverRefreshedAt && (
              <p className="text-center text-xs text-muted-foreground">
                From {providers.map((p) => p.label).join(" and ")} · updated {timeAgo(settings.discoverRefreshedAt)}
              </p>
            )}
          </>
        )}
      </PageBody>
    </>
  );
}

function FilterBar({ filters, topics }: { filters: Filters; topics: string[] }) {
  const chip = (label: React.ReactNode, to: string, active: boolean, key: string) => (
    <Button
      key={key}
      size="sm"
      variant={active ? "default" : "outline"}
      render={<Link href={to} scroll={false} aria-current={active ? "true" : undefined} />}
      nativeButton={false}
    >
      {label}
    </Button>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {chip("For you", href(filters, { view: undefined }), !filters.view, "all")}
        {chip("Saved", href(filters, { view: "saved" }), filters.view === "saved", "saved")}
        <span className="mx-1 h-4 w-px bg-border" />
        {chip("All networks", href(filters, { network: undefined }), !filters.network, "any")}
        {(["linkedin", "twitter"] as const).map((n) =>
          chip(
            <>
              <NetworkIcon network={n} className="size-3.5" />
              {networks[n].label}
            </>,
            href(filters, { network: n }),
            filters.network === n,
            n,
          ),
        )}
        <span className="mx-1 h-4 w-px bg-border" />
        {chip("Strongest", href(filters, { sort: undefined }), !filters.sort, "strong")}
        {chip("Newest", href(filters, { sort: "new" }), filters.sort === "new", "new")}
      </div>
      {topics.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-eyebrow mr-1 text-[11px] text-muted-foreground">Topic</span>
          {[undefined, ...topics].map((t) => (
            <Link
              key={t ?? "any"}
              href={href(filters, { topic: t })}
              scroll={false}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-xs transition-colors hover:bg-muted",
                filters.topic === t && "border-foreground bg-foreground text-background hover:bg-foreground/90",
              )}
            >
              {t ?? "Any"}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function DiscoverCard({ post, isAdmin }: { post: FeedPost; isAdmin: boolean }) {
  const example = post.source === "sample";
  const stats = [
    post.impressions !== null && ["impressions", post.impressions],
    ["likes", post.likes],
    ["comments", post.comments],
    ["reposts", post.reposts],
  ].filter(Boolean) as [string, number][];
  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-center gap-3">
          <Avatar>
            <AvatarFallback>{initials(post.authorName)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <CardTitle className="truncate font-bold">{post.authorName}</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-x-1.5 text-xs">
              <NetworkIcon network={post.network as Network} className="size-3" />
              <span>{[post.authorHandle, timeAgo(post.postedAt), post.topic].filter(Boolean).join(" · ")}</span>
              {example && (
                <Badge variant="caution" className="ml-1">
                  Example data
                </Badge>
              )}
            </CardDescription>
          </div>
        </div>
        <CardAction className="text-right">
          <div className="font-score text-4xl leading-none" aria-label={`${formatMultiple(post.breakout)} the author's usual ${post.metric}`}>
            {formatMultiple(post.breakout)}
          </div>
          <div className="font-eyebrow mt-1 text-[11px] text-muted-foreground">top {post.topPercent}%</div>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="line-clamp-6 whitespace-pre-line">{post.text}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
          {stats.map(([label, value]) => (
            <span key={label}>
              <span className="font-bold text-foreground">{compact.format(value)}</span> {label}
            </span>
          ))}
          <span>
            vs. a usual {compact.format(Math.round(post.authorMedian))} {post.metric}
          </span>
        </div>
      </CardContent>
      <CardFooter className="justify-between gap-2">
        {example ? (
          <span className="text-xs text-muted-foreground">Example post, not a real one</span>
        ) : (
          <a href={post.url} target="_blank" rel="noopener" className="text-xs font-medium underline-offset-4 hover:underline">
            View on {networks[post.network as Network].label}
          </a>
        )}
        <CardActions postId={post.id} authorName={post.authorName} reaction={post.reaction} isAdmin={isAdmin} />
      </CardFooter>
    </Card>
  );
}
