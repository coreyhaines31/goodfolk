import Link from "next/link";
import { Link2, Plus, Send } from "lucide-react";
import { PageBody, PageHeader } from "@/components/page-header";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { configuredNetworks, getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { PostCard } from "./post-card";

export default async function FeedPage() {
  const { user, organizationId, isAdmin } = await getMember();
  const [posts, accounts] = await Promise.all([
    db.post.findMany({
      where: { organizationId, archivedAt: null },
      orderBy: { createdAt: "desc" },
      include: {
        createdBy: { select: { name: true } },
        shares: { select: { network: true, user: { select: { id: true, name: true, image: true } } } },
      },
    }),
    db.account.findMany({ where: { userId: user.id }, select: { providerId: true } }),
  ]);
  const connected = configuredNetworks.filter((n) => accounts.some((a) => a.providerId === n));

  return (
    <>
      <PageHeader
        title="Feed"
        description="Posts your team wants to amplify. Make the words yours, then share."
        actions={
          isAdmin && (
            <Button size="sm" render={<Link href="/posts/new" />}>
              <Plus />
              New post
            </Button>
          )
        }
      />
      <PageBody>
        {configuredNetworks.length > 0 && connected.length === 0 && (
          <Alert>
            <Link2 />
            <AlertTitle>Share in one click</AlertTitle>
            <AlertDescription>Connect LinkedIn or X and goodfolk posts for you, no copy and paste.</AlertDescription>
            <AlertAction>
              <Button size="sm" variant="outline" render={<Link href="/connections" />}>
                Connect accounts
              </Button>
            </AlertAction>
          </Alert>
        )}

        {posts.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Send />
              </EmptyMedia>
              <EmptyTitle>Nothing to share yet</EmptyTitle>
              <EmptyDescription>
                {isAdmin
                  ? "Add a post with suggested text and your team can share it from their own accounts."
                  : "When your team posts something worth sharing, it shows up here."}
              </EmptyDescription>
            </EmptyHeader>
            {isAdmin && (
              <EmptyContent>
                <Button render={<Link href="/posts/new" />}>
                  <Plus />
                  New post
                </Button>
              </EmptyContent>
            )}
          </Empty>
        ) : (
          posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              currentUserId={user.id}
              isAdmin={isAdmin}
              connected={connected}
            />
          ))
        )}
      </PageBody>
    </>
  );
}
