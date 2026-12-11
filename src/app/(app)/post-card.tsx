import { ExternalLink, Lightbulb } from "lucide-react";
import { NetworkIcon } from "@/components/network-icon";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount, AvatarImage } from "@/components/ui/avatar";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { initials, timeAgo } from "@/lib/format";
import { networks, type Network } from "@/lib/networks";
import { PostMenu } from "./post-menu";
import { ShareForm } from "./share-form";

type Sharer = { id: string; name: string; image: string | null };

export function PostCard({
  post,
  currentUserId,
  isAdmin,
  connected,
}: {
  post: {
    id: string;
    title: string;
    linkUrl: string | null;
    linkedinText: string | null;
    xText: string | null;
    notes: string | null;
    createdAt: Date;
    createdBy: { name: string };
    shares: { network: string; user: Sharer }[];
  };
  currentUserId: string;
  isAdmin: boolean;
  connected: Network[];
}) {
  const sharers = [...new Map(post.shares.map((s) => [s.user.id, s.user])).values()];
  const texts = ([["linkedin", post.linkedinText], ["twitter", post.xText]] as const).filter(([, text]) => text) as [Network, string][];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{post.title}</CardTitle>
        <CardDescription>
          {post.createdBy.name} · {timeAgo(post.createdAt)}
        </CardDescription>
        <CardAction className="flex items-center gap-3">
          <Sharers sharers={sharers} />
          {isAdmin && <PostMenu postId={post.id} />}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {post.linkUrl && (
          <a
            href={post.linkUrl}
            target="_blank"
            rel="noopener"
            className="flex items-center gap-3 rounded-lg border bg-muted/40 px-3 py-2 text-sm transition-colors hover:bg-muted"
          >
            <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
            <span className="font-medium">{new URL(post.linkUrl).hostname.replace(/^www\./, "")}</span>
            <span className="truncate text-muted-foreground">{post.linkUrl}</span>
          </a>
        )}
        {post.notes && (
          <Alert className="border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            <Lightbulb />
            <AlertDescription className="text-inherit">{post.notes}</AlertDescription>
          </Alert>
        )}
        <Tabs defaultValue={texts[0][0]}>
          <TabsList>
            {texts.map(([net]) => (
              <TabsTrigger key={net} value={net}>
                <NetworkIcon network={net} className="size-3.5" />
                {networks[net].label}
              </TabsTrigger>
            ))}
          </TabsList>
          {texts.map(([net, text]) => (
            <TabsContent key={net} value={net}>
              <ShareForm
                postId={post.id}
                network={net}
                initialText={text}
                linkUrl={post.linkUrl}
                canPostDirectly={connected.includes(net)}
                alreadyShared={post.shares.some((s) => s.user.id === currentUserId && s.network === net)}
              />
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  );
}

function Sharers({ sharers }: { sharers: Sharer[] }) {
  if (sharers.length === 0) return <span className="text-sm text-muted-foreground">No shares yet</span>;
  const shown = sharers.slice(0, 4);
  return (
    <div className="flex items-center gap-2">
      <AvatarGroup>
        {shown.map((s) => (
          <Avatar key={s.id}>
            {s.image && <AvatarImage src={s.image} alt={s.name} />}
            <AvatarFallback>{initials(s.name)}</AvatarFallback>
          </Avatar>
        ))}
        {sharers.length > shown.length && <AvatarGroupCount>+{sharers.length - shown.length}</AvatarGroupCount>}
      </AvatarGroup>
      <span className="text-sm text-muted-foreground">{sharers.length} shared</span>
    </div>
  );
}
