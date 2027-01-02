"use client";

import { useActionState, useState, useTransition } from "react";
import { Check, Copy, Loader2, RotateCcw, Shuffle, X } from "lucide-react";
import { toast } from "sonner";
import { NetworkIcon } from "@/components/network-icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { commentDraft } from "@/lib/boost/rules";
import { initials } from "@/lib/format";
import { networks, type Network } from "@/lib/networks";
import { saveBoostPreferences, setBoostEnabled, setNudgeStatus } from "./actions";

export type NudgeView = {
  id: string;
  seed: string;
  commentDraft: string;
  authorName: string;
  authorImage: string | null;
  network: Network;
  text: string | null;
  url: string;
  postedAgo: string;
  minutesLeft: number;
};

// One colleague's new post, with a comment draft the teammate edits and posts themselves.
export function NudgeCard({ nudge }: { nudge: NudgeView }) {
  const [text, setText] = useState(nudge.commentDraft);
  const [round, setRound] = useState(0);
  const [pending, start] = useTransition();
  const { label } = networks[nudge.network];
  const first = nudge.authorName.split(" ")[0];
  const xCount = nudge.network === "twitter" ? [...text].length : null;
  const hasPlaceholders = /\[[^\]]{3,}\]/.test(text);

  function copyAndOpen() {
    // Open during the click so popup blockers allow it.
    window.open(nudge.url, "_blank", "noopener");
    navigator.clipboard.writeText(text).then(
      () => toast.success(`Comment copied. Paste it under ${first}'s post, then mark this done.`),
      () => toast(`Couldn't copy. Select the comment and copy it yourself.`),
    );
  }

  function another() {
    const next = round + 1;
    setRound(next);
    setText(commentDraft({ authorName: nudge.authorName, text: nudge.text, network: nudge.network, seed: nudge.seed, round: next }));
  }

  const mark = (status: "done" | "dismissed") =>
    start(async () => {
      try {
        await setNudgeStatus(nudge.id, status);
      } catch {
        toast.error("Couldn't save that. Try again.");
        return;
      }
      toast(status === "done" ? "Nice. Marked done." : "Dismissed.", { action: { label: "Undo", onClick: () => undo(nudge.id) } });
    });

  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-center gap-3">
          <Avatar>
            {nudge.authorImage && <AvatarImage src={nudge.authorImage} alt="" />}
            <AvatarFallback>{initials(nudge.authorName)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <CardTitle className="truncate font-bold">
              {nudge.authorName} posted on {label}
            </CardTitle>
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <NetworkIcon network={nudge.network} className="size-3" />
              {nudge.postedAgo}
            </CardDescription>
          </div>
        </div>
        <CardAction>
          {nudge.minutesLeft > 0 ? (
            <Badge variant="caution">
              {nudge.minutesLeft} min left<span className="hidden sm:inline">&nbsp;in the first hour</span>
            </Badge>
          ) : (
            <Badge variant="outline">First hour is over</Badge>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {nudge.text && <p className="line-clamp-5 border-l-2 pl-3 whitespace-pre-line text-muted-foreground">{nudge.text}</p>}
        <Field>
          <FieldLabel htmlFor={`comment-${nudge.id}`}>Your comment</FieldLabel>
          <Textarea id={`comment-${nudge.id}`} value={text} onChange={(e) => setText(e.target.value)} className="min-h-20" />
          <FieldDescription>
            {hasPlaceholders ? "Fill in the [brackets] so it sounds like you. " : ""}
            goodfolk never comments or reacts for you: copy it, open the post, and post it yourself.
            {xCount !== null && <span className={xCount > 280 ? "text-destructive" : undefined}> {xCount}/280</span>}
          </FieldDescription>
        </Field>
      </CardContent>
      <CardFooter className="flex-wrap justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={another}>
          <Shuffle />
          Another draft
        </Button>
        <div className="flex flex-wrap items-center gap-1">
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => mark("dismissed")}>
            <X />
            Dismiss
          </Button>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => mark("done")}>
            {pending ? <Loader2 className="animate-spin" /> : <Check />}
            Mark done
          </Button>
          <Button size="sm" onClick={copyAndOpen}>
            <Copy />
            Copy and open post
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}

// Puts a nudge back among the new ones, and says so when that fails.
async function undo(id: string) {
  try {
    await setNudgeStatus(id, "new");
  } catch {
    toast.error("Couldn't undo that. Try again.");
  }
}

export function UndoButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" size="xs" disabled={pending} onClick={() => start(() => undo(id))}>
      <RotateCcw />
      Undo
    </Button>
  );
}

export function PreferencesForm({ initial }: { initial: { nudges: boolean; emails: boolean } }) {
  const [result, action, pending] = useActionState(saveBoostPreferences, null);
  const [nudges, setNudges] = useState(initial.nudges);
  return (
    <form action={action} id="preferences">
      <Card>
        <CardHeader>
          <CardTitle className="font-display">Your boost settings</CardTitle>
          <CardDescription>Only you see these. They apply to this workspace.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="nudges" checked={nudges} onChange={(e) => setNudges(e.target.checked)} className="mt-0.5 size-4 accent-primary" />
            <span>
              <span className="font-medium">Show me teammates&apos; new posts</span>
              <span className="block text-muted-foreground">Turn this off to stop all boost nudges, here and by email.</span>
            </span>
          </label>
          <label className="flex items-start gap-3 text-sm has-disabled:opacity-50">
            <input type="checkbox" name="emails" defaultChecked={initial.emails} disabled={!nudges} className="mt-0.5 size-4 accent-primary" />
            <span>
              <span className="font-medium">Email me too</span>
              <span className="block text-muted-foreground">Only in a post&apos;s first hour, one per teammate an hour, and at most 3 a day.</span>
            </span>
          </label>
          {result && (result.ok ? <p className="text-sm text-muted-foreground">{result.message}</p> : <FieldError>{result.message}</FieldError>)}
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" variant="outline" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Save
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

// The admin switch, shown on Settings.
export function BoostSwitch({ enabled, missing }: { enabled: boolean; missing: string[] }) {
  const [pending, start] = useTransition();
  return (
    <Card id="boost">
      <CardHeader>
        <CardTitle className="font-display">Teammate boost</CardTitle>
        <CardDescription>
          When someone posts through goodfolk, nudge their teammates to react and comment in the first hour, with a comment draft each person edits and posts
          themselves. goodfolk never reacts, comments or posts for anyone.
        </CardDescription>
        <CardAction>
          <Badge variant={enabled ? "default" : "outline"}>{enabled ? "On" : "Off"}</Badge>
        </CardAction>
      </CardHeader>
      {enabled && missing.length > 0 && (
        <CardContent>
          <p className="text-sm">Nudges show on everyone&apos;s Boost page. For emails, set:</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-muted-foreground">
            {missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </CardContent>
      )}
      <CardFooter className="justify-between gap-2">
        <span className="text-xs text-muted-foreground">Everyone can opt out of emails or all nudges on their Boost page.</span>
        <Button
          variant={enabled ? "outline" : "default"}
          disabled={pending}
          onClick={() =>
            start(async () => {
              await setBoostEnabled(!enabled);
              toast.success(enabled ? "Teammate boost is off" : "Teammate boost is on");
            })
          }
        >
          {pending && <Loader2 className="animate-spin" />}
          {enabled ? "Turn off" : "Turn on"}
        </Button>
      </CardFooter>
    </Card>
  );
}
