import Link from "next/link";
import { Rocket } from "lucide-react";
import { NetworkIcon } from "@/components/network-icon";
import { PageBody, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { getMember } from "@/lib/auth";
import { boostEnabled } from "@/lib/boost/nudges";
import { firstHourLeft } from "@/lib/boost/rules";
import { db } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { networks, type Network } from "@/lib/networks";
import { NudgeCard, PreferencesForm, UndoButton, type NudgeView } from "./boost-client";

const DAY = 24 * 60 * 60_000;

// Teammates' new posts, each with a comment draft the person edits and posts themselves. Every
// nudge here is the signed-in person's own, in the active workspace.
export default async function BoostPage() {
  const { user, organizationId, isAdmin } = await getMember();
  const now = new Date();
  const [enabled, pref, nudges, mine] = await Promise.all([
    boostEnabled(organizationId),
    db.boostPreference.findUnique({ where: { organizationId_userId: { organizationId, userId: user.id } } }),
    db.boostNudge.findMany({
      where: { organizationId, userId: user.id, createdAt: { gte: new Date(now.getTime() - 7 * DAY) } },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        shareId: true,
        status: true,
        commentDraft: true,
        updatedAt: true,
        share: { select: { network: true, text: true, externalUrl: true, createdAt: true, user: { select: { name: true, image: true } } } },
      },
    }),
    // The person's own recent posts, with how many teammates were nudged. Who acted stays private.
    db.share.findMany({
      where: { organizationId, userId: user.id, externalUrl: { not: null }, createdAt: { gte: new Date(now.getTime() - 7 * DAY) } },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, network: true, text: true, externalUrl: true, createdAt: true, _count: { select: { boostNudges: true } } },
    }),
  ]);
  const nudgesOn = pref?.nudges ?? true;
  const open: NudgeView[] = nudges
    .filter((n) => n.status === "new" && n.share.externalUrl)
    .map((n) => ({
      id: n.id,
      seed: `${user.id}:${n.shareId}`,
      commentDraft: n.commentDraft,
      authorName: n.share.user.name,
      authorImage: n.share.user.image,
      network: n.share.network as Network,
      text: n.share.text,
      url: n.share.externalUrl!,
      postedAgo: timeAgo(n.share.createdAt),
      minutesLeft: firstHourLeft(n.share.createdAt, now),
    }));
  const handled = nudges.filter((n) => n.status !== "new").slice(0, 10);

  return (
    <>
      <PageHeader title="Boost" description="Your teammates' new posts. A reaction and a real comment in the first hour help them reach more people." />
      <PageBody>
        {!enabled && (
          <Alert>
            <Rocket />
            <AlertTitle>Teammate boost is off for this workspace</AlertTitle>
            <AlertDescription>
              {isAdmin ? (
                <>
                  Turn it on in{" "}
                  <Link href="/settings#boost" className="underline underline-offset-4">
                    Settings
                  </Link>{" "}
                  and teammates get a nudge here, and by email, when someone posts.
                </>
              ) : (
                "When an admin turns it on, your teammates' new posts show up here."
              )}
            </AlertDescription>
          </Alert>
        )}

        {!enabled ? null : nudgesOn ? (
          open.length ? (
            open.map((n) => <NudgeCard key={n.id} nudge={n} />)
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Rocket />
                </EmptyMedia>
                <EmptyTitle>No new posts from teammates</EmptyTitle>
                <EmptyDescription>
                  When a teammate posts through goodfolk, it shows up here with a comment draft ready. Posts opened in LinkedIn or X&apos;s own post box
                  don&apos;t, because goodfolk can&apos;t see where they landed.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )
        ) : (
          <p className="text-sm text-muted-foreground">You turned boost nudges off. Turn them back on below to see teammates&apos; new posts here.</p>
        )}

        {enabled && nudgesOn && handled.length > 0 && (
          <Card size="sm">
            <CardHeader>
              <CardTitle className="font-eyebrow text-xs text-muted-foreground">Done and dismissed</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col divide-y">
              {handled.map((n) => (
                <div key={n.id} className="flex items-center gap-2 py-2 text-sm first:pt-0 last:pb-0">
                  <NetworkIcon network={n.share.network as Network} className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">
                    {n.status === "done" ? "Done" : "Dismissed"}: {n.share.user.name}&apos;s {networks[n.share.network as Network].label} post
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(n.updatedAt)}</span>
                  {n.share.externalUrl && (
                    <Button variant="ghost" size="xs" render={<a href={n.share.externalUrl} target="_blank" rel="noopener" />} nativeButton={false}>
                      Open
                    </Button>
                  )}
                  <UndoButton id={n.id} />
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {enabled && mine.length > 0 && (
          <Card size="sm">
            <CardHeader>
              <CardTitle className="font-eyebrow text-xs text-muted-foreground">Your recent posts</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col divide-y">
              {mine.map((s) => (
                <div key={s.id} className="flex items-center gap-2 py-2 text-sm first:pt-0 last:pb-0">
                  <NetworkIcon network={s.network as Network} className="size-3.5 shrink-0" />
                  <a href={s.externalUrl!} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate underline-offset-4 hover:underline">
                    {s.text?.replace(/\s+/g, " ") || `Your ${networks[s.network as Network].label} post`}
                  </a>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {s._count.boostNudges ? `${s._count.boostNudges} ${s._count.boostNudges === 1 ? "teammate" : "teammates"} nudged` : "No teammates nudged"} ·{" "}
                    {timeAgo(s.createdAt)}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <PreferencesForm initial={{ nudges: nudgesOn, emails: pref?.emails ?? true }} />
      </PageBody>
    </>
  );
}
