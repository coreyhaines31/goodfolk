"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { AlertTriangle, CalendarPlus, Check, ExternalLink, Lightbulb, Loader2, Save, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { NetworkIcon } from "@/components/network-icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { timeAgo } from "@/lib/format";
import { isUnconfirmed, networks, type Network } from "@/lib/networks";
import { cn } from "@/lib/utils";
import { cancelScheduled, scheduleShare } from "../../plan/actions";
import { deleteDraft, postDraft, recordDraftComposerShare, saveDraft } from "../actions";

type Draft = { id: string; network: Network; text: string; inspiration: string | null; sourceUrl: string | null };
type Scheduled = { id: string; scheduledFor: string; status: string; error: string | null };
type Share = { id: string; network: Network; method: string; externalUrl: string | null; createdAt: string };

const useMounted = () => useSyncExternalStore(() => () => {}, () => true, () => false);
const pad = (n: number) => String(n).padStart(2, "0");
const localInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const whenLabel = (iso: string) => new Date(iso).toLocaleString([], { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function tomorrowAtNine() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d;
}

export function DraftEditor({ draft, scheduled, shares, connected }: { draft: Draft; scheduled: Scheduled | null; shares: Share[]; connected: Network[] }) {
  const router = useRouter();
  const mounted = useMounted();
  const [network, setNetwork] = useState<Network>(draft.network);
  const [text, setText] = useState(draft.text);
  const [saved, setSaved] = useState({ network: draft.network, text: draft.text });
  const [when, setWhen] = useState(() => (scheduled && scheduled.status !== "failed" ? localInput(new Date(scheduled.scheduledFor)) : localInput(tomorrowAtNine())));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { label, composerUrl } = networks[network];
  const canPost = connected.includes(network);
  const xCount = network === "twitter" ? [...text].length : null;
  const tooLong = (xCount ?? 0) > 280;
  const dirty = saved.network !== network || saved.text !== text;
  const hasPlaceholders = /\[[^\]]{3,}\]/.test(text);

  function save() {
    start(async () => {
      await saveDraft(draft.id, { network, text });
      setSaved({ network, text });
      toast.success("Draft saved");
    });
  }

  function post() {
    setError(null);
    start(async () => {
      const result = await postDraft(draft.id, { network, text });
      if (!result.ok) {
        setError(result.error);
        if (result.reconnect) toast.error(result.error, { action: { label: "Reconnect", onClick: () => router.push("/connections") } });
        return;
      }
      setSaved({ network, text });
      toast.success(`Posted to ${label}`, { action: { label: "View", onClick: () => window.open(result.url, "_blank", "noopener") } });
    });
  }

  function openComposer() {
    // Open during the click so popup blockers allow it.
    window.open(composerUrl({ text }), "_blank", "noopener");
    start(async () => {
      await recordDraftComposerShare(draft.id, { network, text });
      setSaved({ network, text });
    });
  }

  function schedule() {
    setError(null);
    start(async () => {
      const result = await scheduleShare({ id: scheduled?.id, draftId: draft.id, network, text, scheduledFor: new Date(when).toISOString() });
      if (!result.ok) return setError(result.error);
      setSaved({ network, text });
      toast.success(`Scheduled for ${whenLabel(new Date(when).toISOString())}`);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        {scheduled?.status === "failed" && (
          <Alert className="border-stop/40">
            <AlertTriangle className="text-destructive" />
            {isUnconfirmed(scheduled.error) ? (
              <>
                <AlertTitle>We couldn&apos;t confirm this post went out</AlertTitle>
                <AlertDescription>{scheduled.error} Only post it again or pick a new time if it isn&apos;t there.</AlertDescription>
              </>
            ) : (
              <>
                <AlertTitle>This post didn&apos;t go out</AlertTitle>
                <AlertDescription>{scheduled.error} Your text is saved; post it now or pick a new time.</AlertDescription>
              </>
            )}
          </Alert>
        )}
        <Card>
          <CardHeader>
            <Tabs value={network} onValueChange={(v) => setNetwork(v as Network)}>
              <TabsList>
                {(["linkedin", "twitter"] as const).map((n) => (
                  <TabsTrigger key={n} value={n}>
                    <NetworkIcon network={n} className="size-3.5" />
                    {networks[n].label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <Textarea aria-label="Your post" className="min-h-64 resize-y" value={text} onChange={(e) => setText(e.target.value)} />
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {xCount !== null && <span className={cn("tabular-nums", tooLong && "font-bold text-destructive")}>{xCount} / 280</span>}
              {hasPlaceholders && <span>Replace the [brackets] with your own example before posting.</span>}
              {dirty && <span className="ml-auto">Unsaved changes</span>}
            </div>
          </CardContent>
          <CardFooter className="flex-wrap justify-between gap-2">
            <div className="flex gap-2">
              <Button variant="outline" disabled={pending || !dirty} onClick={save}>
                <Save />
                Save
              </Button>
              <DeleteDraft id={draft.id} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant={canPost ? "outline" : "default"} disabled={pending || !text.trim()} onClick={openComposer}>
                <ExternalLink />
                Open in {label}
              </Button>
              {canPost && (
                <Button variant="go" disabled={pending || !text.trim() || tooLong} onClick={post}>
                  {pending ? <Loader2 className="animate-spin" /> : <Send />}
                  Post to {label}
                </Button>
              )}
            </div>
          </CardFooter>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle>Schedule it</CardTitle>
            <CardDescription>
              {scheduled && scheduled.status !== "failed"
                ? `Going out ${mounted ? whenLabel(scheduled.scheduledFor) : "soon"} on ${networks[network].label}. Saving a new time moves it.`
                : "goodfolk posts it from your own account at the time you pick. It also shows on Your week."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canPost ? (
              <div className="flex flex-wrap items-end gap-2">
                <Field className="w-auto">
                  <FieldLabel htmlFor="draft-when">When</FieldLabel>
                  <Input id="draft-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="w-auto" />
                </Field>
                <Button variant="go" disabled={pending || !text.trim() || !when || tooLong} onClick={schedule}>
                  <CalendarPlus />
                  {scheduled ? "Reschedule" : "Schedule"}
                </Button>
                {scheduled && scheduled.status !== "posting" && (
                  <Button
                    variant="ghost"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        await cancelScheduled(scheduled.id);
                        toast("Unscheduled. It's still here as a draft.");
                        router.refresh();
                      })
                    }
                  >
                    Unschedule
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                <Link href="/connections" className="font-medium text-foreground underline underline-offset-4">
                  Connect {label}
                </Link>{" "}
                to schedule or post directly. &ldquo;Open in {label}&rdquo; works without connecting.
              </p>
            )}
            {error && <FieldError className="mt-2">{error}</FieldError>}
          </CardContent>
        </Card>

        {shares.length > 0 && (
          <div className="flex flex-col gap-1 text-sm">
            {shares.map((s) => (
              <div key={s.id} className="flex items-center gap-2 text-muted-foreground">
                <Check className="size-4 text-go" />
                <NetworkIcon network={s.network} className="size-3.5" />
                {s.method === "api" ? "Posted" : "Opened in"} {networks[s.network].label} {mounted && timeAgo(new Date(s.createdAt))}
                {s.externalUrl && (
                  <a href={s.externalUrl} target="_blank" rel="noopener" className="font-medium text-foreground underline-offset-4 hover:underline">
                    View
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <aside className="flex flex-col gap-3">
        {draft.inspiration && (
          <Card size="sm" className="bg-muted/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lightbulb className="size-4" />
                Inspiration
              </CardTitle>
              <CardDescription>Riff on the idea. Don&apos;t copy the words.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <p className="line-clamp-[14] text-sm whitespace-pre-line">{draft.inspiration}</p>
              {draft.sourceUrl && (
                <a href={draft.sourceUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline">
                  <ExternalLink className="size-3" />
                  View the original
                </a>
              )}
            </CardContent>
          </Card>
        )}
        <FieldDescription>Drafts are private to you. Admins see which pillars you picked, never your drafts.</FieldDescription>
      </aside>
    </div>
  );
}

function DeleteDraft({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="ghost" />}>
        <Trash2 />
        Delete
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Delete this draft?</DialogTitle>
          <DialogDescription>If it&apos;s scheduled, it won&apos;t go out. Anything you already posted stays posted.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Keep it</DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await deleteDraft(id);
                if (result) toast.error(result.error);
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Delete draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
