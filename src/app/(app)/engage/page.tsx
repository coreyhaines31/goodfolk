import Link from "next/link";
import { FlaskConical, KeyRound, MessageSquareReply, Target, TriangleAlert } from "lucide-react";
import { PageBody, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { discoverProviders } from "@/lib/discover/provider";
import { ensureTodayList, loadList } from "@/lib/engage/list";
import { DAILY_MIN } from "@/lib/engage/select";
import { canRead, targetKey } from "@/lib/engage/sources";
import { timeAgo } from "@/lib/format";
import { generatorLabel, type GeneratorId } from "@/lib/ideas/generator";
import { networks, type Network } from "@/lib/networks";
import { getWorkspaceSettings } from "@/lib/settings";
import { EngageList } from "./engage-list";

// Each person's daily engagement list: a few fresh posts worth a thoughtful comment, each with a
// drafted comment they edit, copy and post themselves. Private to them.
export default async function EngagePage() {
  const { user, organizationId, isAdmin } = await getMember();
  await ensureTodayList(organizationId, { id: user.id, name: user.name });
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
    used.size === 2
      ? `${generatorLabel("ai")}, some by the built-in generator`
      : generatorLabel(used.size ? [...used][0] : aiOn ? "ai" : "builtin");

  return (
    <>
      <PageHeader
        title="Engage"
        description="A few fresh posts worth a thoughtful comment today. Edit the draft, copy it, and post it yourself. Only you see your list."
        actions={
          <>
            <Badge variant="outline">Comments by {writer}</Badge>
            {isAdmin && (
              <Button size="sm" variant="outline" render={<Link href="/engage/targets" />} nativeButton={false}>
                <Target />
                Targets
              </Button>
            )}
          </>
        }
      />
      <PageBody>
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
            <Empty className="border">
              <EmptyHeader>
                <EmptyTitle>No fresh posts today</EmptyTitle>
                <EmptyDescription>Nothing new from the last week that you haven&apos;t already handled. Check back tomorrow morning.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )
        ) : (
          <>
            <EngageList
              items={items.map((i) => ({
                id: i.id,
                network: i.network as Network,
                url: i.url,
                authorName: i.authorName,
                authorHandle: i.authorHandle,
                text: i.text,
                ago: timeAgo(i.postedAt),
                why: i.why ? i.why.split(" · ") : [],
                draft: i.draft,
                comment: i.comment,
                status: i.status as "open" | "done" | "skipped",
                example: i.source === "sample",
              }))}
            />
            {items.length < DAILY_MIN && (
              <p className="text-center text-xs text-muted-foreground">
                Only {items.length} fresh {items.length === 1 ? "post" : "posts"} today.
                {isAdmin && " Add target accounts or prospects, or widen the niche, for a fuller list."}
              </p>
            )}
          </>
        )}
        <p className="text-center text-xs text-muted-foreground">
          A new list every day at 10:00 UTC · goodfolk never comments, reacts or posts for you.
          {isAdmin && !aiOn && " Set AI_GATEWAY_API_KEY to have a model draft comments in each person's voice."}
        </p>
      </PageBody>
    </>
  );
}
