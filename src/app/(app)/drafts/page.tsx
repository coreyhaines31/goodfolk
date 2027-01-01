import Link from "next/link";
import { Compass, Lightbulb, NotebookPen } from "lucide-react";
import { NetworkIcon } from "@/components/network-icon";
import { PageBody, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { isUnconfirmed, type Network } from "@/lib/networks";

// The teammate's own drafts, from Discover riffs and Ideas. Private: only they see this list.
export default async function DraftsPage() {
  const { user, organizationId } = await getMember();
  const drafts = await db.draft.findMany({
    where: { organizationId, userId: user.id },
    orderBy: { updatedAt: "desc" },
    include: {
      scheduled: { where: { status: { in: ["scheduled", "posting", "failed"] } }, select: { status: true, error: true }, take: 1 },
      _count: { select: { shares: true } },
    },
  });

  return (
    <>
      <PageHeader title="Drafts" description="Your own posts in progress. Only you can see them." />
      <PageBody>
        {drafts.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <NotebookPen />
              </EmptyMedia>
              <EmptyTitle>No drafts yet</EmptyTitle>
              <EmptyDescription>Riff on a breakout post in Discover, or turn one of your ideas into a draft.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row justify-center">
              <Button variant="outline" render={<Link href="/discover" />} nativeButton={false}>
                <Compass />
                Discover
              </Button>
              <Button variant="outline" render={<Link href="/ideas" />} nativeButton={false}>
                <Lightbulb />
                Ideas
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <Card>
            <CardContent className="flex flex-col divide-y">
              {drafts.map((d) => {
                const status = d.scheduled[0]?.status;
                const unsure = status === "failed" && isUnconfirmed(d.scheduled[0].error);
                return (
                  <Link key={d.id} href={`/drafts/${d.id}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0 hover:opacity-80">
                    <NetworkIcon network={d.network as Network} className="size-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">{d.title}</div>
                      <div className="truncate text-xs text-muted-foreground">{d.text || "Empty draft"}</div>
                    </div>
                    {unsure ? (
                      <Badge variant="destructive">Check your profile</Badge>
                    ) : status === "failed" ? (
                      <Badge variant="destructive">Didn&apos;t go out</Badge>
                    ) : status ? (
                      <Badge variant="secondary">Scheduled</Badge>
                    ) : d._count.shares > 0 ? (
                      <Badge variant="go">Shared</Badge>
                    ) : (
                      <Badge variant="outline">Draft</Badge>
                    )}
                    <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{timeAgo(d.updatedAt)}</span>
                  </Link>
                );
              })}
            </CardContent>
          </Card>
        )}
      </PageBody>
    </>
  );
}
