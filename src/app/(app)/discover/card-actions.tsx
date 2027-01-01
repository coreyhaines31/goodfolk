"use client";

import { useTransition } from "react";
import { Bookmark, BookmarkCheck, EyeOff, Loader2, MoreHorizontal, PenLine, RefreshCw, UserX, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { hideAuthor, hidePost, reactToPost, refreshFeed, riffOnPost } from "./actions";

export function CardActions({
  postId,
  authorName,
  reaction,
  isAdmin,
}: {
  postId: string;
  authorName: string;
  reaction: "saved" | "dismissed" | null;
  isAdmin: boolean;
}) {
  const [pending, start] = useTransition();
  const [riffing, startRiff] = useTransition();
  const saved = reaction === "saved";

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        aria-pressed={saved}
        onClick={() => start(() => reactToPost(postId, "saved"))}
      >
        {saved ? <BookmarkCheck /> : <Bookmark />}
        {saved ? "Saved" : "Save"}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await reactToPost(postId, "dismissed");
            if (reaction !== "dismissed") toast("Dismissed. You won't see this post again.");
          })
        }
      >
        <X />
        {reaction === "dismissed" ? "Undo dismiss" : "Dismiss"}
      </Button>
      {isAdmin && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Admin actions" />}>
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() =>
                start(async () => {
                  await hidePost(postId);
                  toast.success("Hidden from everyone's feed");
                })
              }>
              <EyeOff />
              Hide for the team
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() =>
                start(async () => {
                  await hideAuthor(postId);
                  toast.success(`Hid posts from ${authorName}`);
                })
              }>
              <UserX />
              Hide everything from {authorName}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button size="sm" disabled={riffing} onClick={() => startRiff(() => riffOnPost(postId))}>
        {riffing ? <Loader2 className="animate-spin" /> : <PenLine />}
        Riff on this
      </Button>
    </div>
  );
}

export function RefreshButton() {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const { fetched, errors } = await refreshFeed();
          if (errors) toast.error("Part of the refresh failed. The details are at the top of the page.");
          else toast.success(`Found ${fetched} breakout ${fetched === 1 ? "post" : "posts"}`);
        })
      }
    >
      <RefreshCw className={pending ? "animate-spin" : undefined} />
      Refresh
    </Button>
  );
}
