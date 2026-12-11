import Link from "next/link";
import { configuredNetworks, getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { Network } from "@/lib/networks";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ShareForm } from "./share-form";
import { ArchiveButton } from "./archive-button";

export default async function FeedPage() {
  const user = await getUser();
  const [posts, accounts] = await Promise.all([
    db.post.findMany({
      where: { archivedAt: null },
      orderBy: { createdAt: "desc" },
      include: { shares: { select: { userId: true, network: true } } },
    }),
    db.account.findMany({ where: { userId: user.id }, select: { providerId: true } }),
  ]);
  const connected = new Set(accounts.map((a) => a.providerId));

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Posts to share</h1>
      {posts.length === 0 && (
        <p className="text-muted-foreground">
          Nothing to share yet.{" "}
          {user.role === "admin" && (
            <Link className="text-emerald-700 underline" href="/posts/new">
              Add the first post
            </Link>
          )}
        </p>
      )}
      <div className="space-y-6">
        {posts.map((post) => {
          const sharers = new Set(post.shares.map((s) => s.userId)).size;
          const texts: [Network, string | null][] = [
            ["linkedin", post.linkedinText],
            ["twitter", post.xText],
          ];
          return (
            <Card key={post.id}>
              <CardHeader className="flex flex-row items-baseline justify-between gap-4">
                <CardTitle className="text-lg">{post.title}</CardTitle>
                <span className="shrink-0 text-sm text-muted-foreground">
                  {sharers} {sharers === 1 ? "person" : "people"} shared
                </span>
              </CardHeader>
              <CardContent className="space-y-4">
                {post.linkUrl && (
                  <a href={post.linkUrl} target="_blank" rel="noopener" className="break-all text-emerald-700 underline">
                    {post.linkUrl}
                  </a>
                )}
                {post.notes && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm">{post.notes}</p>}
                <p className="text-sm text-muted-foreground">Edit the text to make it yours, then share.</p>
                {texts.map(
                  ([net, text]) =>
                    text && (
                      <ShareForm
                        key={net}
                        postId={post.id}
                        network={net}
                        initialText={text}
                        linkUrl={post.linkUrl}
                        canPostDirectly={configuredNetworks.includes(net) && connected.has(net)}
                        alreadyShared={post.shares.some((s) => s.userId === user.id && s.network === net)}
                      />
                    ),
                )}
                {user.role === "admin" && <ArchiveButton postId={post.id} />}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}
