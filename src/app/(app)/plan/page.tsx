import { PageBody, PageHeader } from "@/components/page-header";
import { configuredNetworks, getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { PlanBoard } from "./plan-board";

// The weekly session: pick starting points from the feed, make each one yours, and time it.
export default async function PlanPage() {
  const { user, organizationId } = await getMember();
  const since = new Date();
  since.setDate(since.getDate() - 7);
  const [posts, scheduled, accounts] = await Promise.all([
    db.post.findMany({
      where: { organizationId, archivedAt: null },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, title: true, linkUrl: true, linkedinText: true, xText: true, shares: { where: { userId: user.id }, select: { network: true } } },
    }),
    db.scheduledShare.findMany({
      where: { organizationId, userId: user.id, OR: [{ scheduledFor: { gte: since } }, { status: "failed" }] },
      orderBy: { scheduledFor: "asc" },
      include: { post: { select: { title: true } }, draft: { select: { title: true } } },
    }),
    db.account.findMany({ where: { userId: user.id }, select: { providerId: true } }),
  ]);
  const connected = configuredNetworks.filter((n) => accounts.some((a) => a.providerId === n));

  return (
    <>
      <PageHeader title="Your week" description="Pick three or four, make the words yours, and goodfolk posts each one at its time." />
      <PageBody>
        <PlanBoard
          posts={posts.map(({ shares, ...p }) => ({ ...p, shared: shares.map((s) => s.network) }))}
          scheduled={scheduled.map((s) => ({
            id: s.id,
            postId: s.postId,
            draftId: s.draftId,
            title: s.post?.title ?? s.draft?.title ?? "Your own post",
            network: s.network as "linkedin" | "twitter",
            text: s.text,
            scheduledFor: s.scheduledFor.toISOString(),
            status: s.status,
            error: s.error,
          }))}
          connected={connected}
        />
      </PageBody>
    </>
  );
}
