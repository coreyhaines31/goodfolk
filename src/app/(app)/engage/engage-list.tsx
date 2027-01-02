"use client";

import { useState, useTransition } from "react";
import { Check, Copy, ExternalLink, RotateCcw, SkipForward, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { NetworkIcon } from "@/components/network-icon";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { initials } from "@/lib/format";
import { networks, type Network } from "@/lib/networks";
import { cn } from "@/lib/utils";
import { saveComment, setItemStatus } from "./actions";

type Status = "open" | "done" | "skipped";
export type Item = {
  id: string;
  network: Network;
  url: string;
  authorName: string;
  authorHandle: string | null;
  text: string;
  ago: string;
  why: string[];
  draft: string;
  comment: string;
  status: Status;
  example: boolean;
};

export function EngageList({ items }: { items: Item[] }) {
  const handled = items.filter((i) => i.status !== "open").length;
  return (
    <>
      <Progress value={(handled / items.length) * 100} aria-label="Today's progress">
        <span className="text-sm">
          <span className="font-bold tabular-nums">
            {handled} of {items.length}
          </span>{" "}
          handled today
        </span>
      </Progress>
      {items.map((item) => (
        <EngageCard key={item.id} item={item} />
      ))}
    </>
  );
}

function EngageCard({ item }: { item: Item }) {
  const [comment, setComment] = useState(item.comment);
  const [saved, setSaved] = useState(item.comment);
  const [expanded, setExpanded] = useState(false);
  const [pending, start] = useTransition();
  const { label } = networks[item.network];
  const xCount = item.network === "twitter" ? [...comment].length : null;
  const hasPlaceholders = /\[[^\]]{3,}\]/.test(comment);

  const save = async () => {
    if (comment === saved || !comment.trim()) return;
    await saveComment(item.id, comment);
    setSaved(comment);
  };

  function copy() {
    // Open the post during the click so popup blockers allow it.
    if (!item.example) window.open(item.url, "_blank", "noopener");
    start(async () => {
      try {
        await navigator.clipboard.writeText(comment);
        toast.success(item.example ? "Copied" : `Copied. Paste it under the post on ${label}, then mark it done.`);
      } catch {
        toast.error("Couldn't copy. Select the text and copy it yourself.");
      }
      await save();
    });
  }

  const mark = (status: Status) => start(() => setItemStatus(item.id, status));

  if (item.status !== "open") {
    return (
      <Card size="sm" className="opacity-70">
        <CardContent className="flex items-center gap-3">
          <NetworkIcon network={item.network} className="size-3.5 shrink-0" />
          <p className="min-w-0 flex-1 truncate">
            <span className="font-bold">{item.authorName}</span> · {item.text.replace(/\s+/g, " ").slice(0, 100)}
          </p>
          <Badge variant={item.status === "done" ? "go" : "outline"}>{item.status === "done" ? "Done" : "Skipped"}</Badge>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => mark("open")}>
            <Undo2 />
            Undo
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-center gap-3">
          <Avatar>
            <AvatarFallback>{initials(item.authorName)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <CardTitle className="truncate font-bold">{item.authorName}</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-x-1.5 text-xs">
              <NetworkIcon network={item.network} className="size-3" />
              <span>{[item.authorHandle, item.ago].filter(Boolean).join(" · ")}</span>
              {item.example && (
                <Badge variant="caution" className="ml-1">
                  Example data
                </Badge>
              )}
            </CardDescription>
          </div>
        </div>
        {item.why.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {item.why.map((w) => (
              <Badge key={w} variant="outline" className="font-normal">
                {w}
              </Badge>
            ))}
          </div>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div>
          <p className={cn("whitespace-pre-line text-sm", !expanded && "line-clamp-4")}>{item.text}</p>
          {item.text.length > 280 && (
            <button type="button" className="mt-1 text-xs text-muted-foreground underline-offset-4 hover:underline" onClick={() => setExpanded(!expanded)}>
              {expanded ? "Show less" : "Show the whole post"}
            </button>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`comment-${item.id}`} className="text-xs font-bold">
            Your comment
          </label>
          <Textarea id={`comment-${item.id}`} value={comment} onChange={(e) => setComment(e.target.value)} onBlur={() => start(save)} className="min-h-20" />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {hasPlaceholders && <span className="text-caution-text">Fill in the [brackets] with your own words.</span>}
            {xCount !== null && <span className={cn("tabular-nums", xCount > 280 && "text-destructive")}>{xCount}/280</span>}
            {comment !== item.draft && (
              <button type="button" className="inline-flex items-center gap-1 underline-offset-4 hover:underline" onClick={() => setComment(item.draft)}>
                <RotateCcw className="size-3" />
                Back to the draft
              </button>
            )}
          </div>
        </div>
      </CardContent>
      <CardFooter className="flex-wrap justify-between gap-2">
        {item.example ? (
          <span className="text-xs text-muted-foreground">Example post, not a real one</span>
        ) : (
          <a href={item.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline">
            Open on {label}
            <ExternalLink className="size-3" />
          </a>
        )}
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => mark("skipped")}>
            <SkipForward />
            Skip
          </Button>
          <Button size="sm" variant="outline" disabled={pending || !comment.trim()} onClick={copy}>
            <Copy />
            {item.example ? "Copy" : "Copy and open post"}
          </Button>
          <Button size="sm" variant="go" disabled={pending} onClick={() => start(async () => {
            await save();
            await setItemStatus(item.id, "done");
          })}>
            <Check />
            I posted it
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}
