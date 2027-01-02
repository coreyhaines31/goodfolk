import { Suspense } from "react";
import Link from "next/link";
import { FlaskConical, KeyRound, MessageSquareReply, Target, TriangleAlert } from "lucide-react";
import { PageBody, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { discoverProviders } from "@/lib/discover/provider";
import { ensureTodayList, loadList } from "@/lib/engage/list";
import { DAILY_MIN } from "@/lib/engage/select";
import { canRead, targetKey } from "@/lib/engage/sources";
import { safePostUrl } from "@/lib/engage/targets";
import { timeAgo } from "@/lib/format";
import { generatorLabel, type GeneratorId } from "@/lib/ideas/generator";
import { networks, type Network } from "@/lib/networks";
import { getWorkspaceSettings } from "@/lib/settings";
import { EngageList } from "./engage-list";

// Each person's daily engagement list: a few fresh posts worth a thoughtful comment, each with a
// drafted comment they edit, copy and post themselves. Private to them. Preparing a list can wait
// on X, Treg and the AI model, so the header shows at once and the list streams in.
export default async function EngagePage() {
  const { isAdmin } = await getMember();
  return (
    <>
      <PageHeader
        title="Engage"
        description="A few fresh posts worth a thoughtful comment today. Edit the draft, copy it, and post it yourself. Only you see your list."
        actions={
          isAdmin && (
            <Button size="sm" variant="outline" render={<Link href="/engage/targets" />} nativeButton={false}>
              <Target />
              Targets
            </Button>
          )
        }
      />
      <PageBody>
        <Suspense fallback={<ListSkeleton />}>
          <TodayList />
        </Suspense>
        <p className="text-center text-xs text-muted-foreground">A new list every day at 10:00 UTC · goodfolk never comments, reacts or posts for you.</p>
      </PageBody>
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-label="Preparing today's list">
      <Skeleton className="h-5 w-56" />
      <Skeleton className="h-64 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

async function TodayList() {
  const { user, organizationId, isAdmin } = await getMember();
  // A source or the model failing shouldn't break the page: show whatever list exists.
  let prepareFailed = false;
  try {
    await ensureTodayList(organizationId, { id: user.id, name: user.name });
  } catch (err) {
    console.error("Engage list", organizationId, user.id, err);
    prepareFailed = true;
  }
  const [{ items }, settings, targets, failed] = await Promise.all([
    loadList(organizationId, user.id),
    getWorkspaceSettings(organizationId),
    db.engageTarget.groupBy({ by: ["network"], where: { organizationId }, _count: { _all: true } }),
    db.engageTarget.count({ where: { organizationId, error: { not: null } } }),
  ]);

  const example = discoverProviders().some((p) => p.example);
  const nicheSet = settings.nicheTopics.length + settings.nicheKeywords.length + settings.watchedAccounts.length > 0;
  const targetCount = targets.reduce((n, t) => n + t._count._all, 0);
  const unreadable = targets.filter((t) => !canRead(t.network));
  const aiOn = Boolean(process.env.AI_GATEWAY_API_KEY);
  const used = new Set(items.map((i) => i.generator as GeneratorId));
  const writer =
    used.size === 2 ? `${generatorLabel("ai")}, some by the built-in generator` : generatorLabel(used.size ? [...used][0] : aiOn ? "ai" : "builtin");

  return (
    <>
      {prepareFailed && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Today&apos;s list couldn&apos;t be fully prepared</AlertTitle>
          <AlertDescription>
            {items.length ? "Here's what's ready. Reload in a minute to try again." : "Something went wrong getting today's posts. Reload in a minute to try again."}
          </AlertDescription>
        </Alert>
      )}
      {example && (
        <Alert className="border-caution/60">
          <FlaskConical />
          <AlertTitle>You&apos;re looking at example data</AlertTitle>
          <AlertDescription>
            These posts and people are made up, so you can see how Engage works. None of them link to a real post.{" "}
            {isAdmin
              ? "Add X_BEARER_TOKEN for X or TREG_API_KEY for LinkedIn to show real posts from your niche and your targets."
              : "Your admin can connect a source to show real posts."}
          </AlertDescription>
        </Alert>
      )}
      {unreadable.length > 0 && (
        <Alert className="border-caution/60">
          <KeyRound />
          <AlertTitle>Some targets can&apos;t be read yet</AlertTitle>
          <AlertDescription>
            {isAdmin
              ? unreadable
                  .map((t) => `${t._count._all} ${networks[t.network as Network].label} ${t._count._all === 1 ? "account needs" : "accounts need"} ${targetKey[t.network as Network]}`)
                  .join(". ") + `. Until ${unreadable.length > 1 ? "they're" : "it's"} set, their posts don't show up here.`
              : "Your admin added accounts to engage with that goodfolk can't read yet, so their posts are missing today."}
          </AlertDescription>
        </Alert>
      )}
      {isAdmin && failed > 0 && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>
            Reading {failed} {failed === 1 ? "target" : "targets"} failed
          </AlertTitle>
          <AlertDescription>
            <p>
              The details are on{" "}
              <Link href="/engage/targets" className="underline underline-offset-4">
                Targets
              </Link>
              .
            </p>
          </AlertDescription>
        </Alert>
      )}

      {items.length === 0 ? (
        !example && !nicheSet && targetCount === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <MessageSquareReply />
              </EmptyMedia>
              <EmptyTitle>Nothing to engage with yet</EmptyTitle>
              <EmptyDescription>
                {isAdmin
                  ? "Engage picks posts from Discover's niche and from target accounts and prospects you add. Set one of them up and everyone gets a list each morning."
                  : "Once an admin sets your company's niche or adds accounts to engage with, a few posts show up here each morning."}
              </EmptyDescription>
            </EmptyHeader>
            {isAdmin && (
              <EmptyContent className="flex-row justify-center">
                <Button render={<Link href="/engage/targets" />} nativeButton={false}>
                  Add targets
                </Button>
                <Button variant="outline" render={<Link href="/settings#niche" />} nativeButton={false}>
                  Set the niche
                </Button>
              </EmptyContent>
            )}
          </Empty>
        ) : (
          !prepareFailed && (
            <Empty className="border">
              <EmptyHeader>
                <EmptyTitle>No fresh posts today</EmptyTitle>
                <EmptyDescription>Nothing new from the last week that you haven&apos;t already handled. Check back tomorrow morning.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )
        )
      ) : (
        <>
          <EngageList
            writer={writer}
            items={items.map((i) => {
              const example = i.source === "sample";
              return {
                id: i.id,
                network: i.network as Network,
                // Example posts are never linked, and a real link is opened only if it's safe.
                url: example ? null : safePostUrl(i.url, i.network),
                authorName: i.authorName,
                authorHandle: i.authorHandle,
                text: i.text,
                ago: timeAgo(i.postedAt),
                why: i.why ? i.why.split(" · ") : [],
                draft: i.draft,
                comment: i.comment,
                status: i.status as "open" | "done" | "skipped",
                example,
              };
            })}
          />
          {items.length < DAILY_MIN && (
            <p className="text-center text-xs text-muted-foreground">
              Only {items.length} fresh {items.length === 1 ? "post" : "posts"} today.
              {isAdmin && " Add target accounts or prospects, or widen the niche, for a fuller list."}
            </p>
          )}
        </>
      )}
      {isAdmin && !aiOn && <p className="text-center text-xs text-muted-foreground">Set AI_GATEWAY_API_KEY to have a model draft comments in each person&apos;s voice.</p>}
    </>
  );
}
