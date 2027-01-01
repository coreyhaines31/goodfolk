"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { AlertTriangle, CalendarPlus, Check, Clock, Loader2, Pencil, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { NetworkIcon } from "@/components/network-icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { isUnconfirmed, networks, type Network } from "@/lib/networks";
import { cn } from "@/lib/utils";
import { cancelScheduled, postScheduledNow, scheduleShare } from "./actions";

type Post = { id: string; title: string; linkUrl: string | null; linkedinText: string | null; xText: string | null; shared: string[] };
type Scheduled = { id: string; postId: string | null; draftId: string | null; title: string; network: Network; text: string; scheduledFor: string; status: string; error: string | null };
type Draft = { id?: string; post: Post; network: Network; text: string; when: string };

// Days and times are the teammate's own, so the week renders only in the browser.
const useMounted = () => useSyncExternalStore(() => () => {}, () => true, () => false);

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const pad = (n: number) => String(n).padStart(2, "0");
const localInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const timeLabel = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export function PlanBoard({ posts, scheduled, connected }: { posts: Post[]; scheduled: Scheduled[]; connected: Network[] }) {
  const mounted = useMounted();
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);

  const days = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, []);
  const failed = scheduled.filter((s) => s.status === "failed");
  const upcoming = scheduled.filter((s) => s.status !== "failed");
  const planned = new Set(upcoming.filter((s) => s.status !== "posted").map((s) => `${s.postId}:${s.network}`));

  // The next free weekday morning at 9, so a fresh plan spreads across the week on its own.
  function suggestTime() {
    const busy = new Set(upcoming.map((s) => dayKey(new Date(s.scheduledFor))));
    for (let i = 1; i <= 14; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      d.setHours(9, 0, 0, 0);
      if (d.getDay() !== 0 && d.getDay() !== 6 && !busy.has(dayKey(d))) return d;
    }
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d;
  }

  function openNew(post: Post) {
    const network = (["linkedin", "twitter"] as const).find((n) => connected.includes(n) && textFor(post, n) && !planned.has(`${post.id}:${n}`)) ?? connected[0];
    setDraft({ post, network, text: textFor(post, network), when: localInput(suggestTime()) });
  }

  function openEdit(item: Scheduled) {
    // A teammate's own draft is edited, and rescheduled, in its draft editor.
    if (!item.postId) return item.draftId ? router.push(`/drafts/${item.draftId}`) : toast.error("The draft for this post was deleted.");
    const post = posts.find((p) => p.id === item.postId);
    if (!post) return toast.error("That post is no longer in the feed.");
    const when = item.status === "failed" ? suggestTime() : new Date(item.scheduledFor);
    setDraft({ id: item.id, post, network: item.network, text: item.text, when: localInput(when) });
  }

  if (connected.length === 0) {
    return (
      <Alert>
        <CalendarPlus />
        <AlertTitle>Connect an account to plan your week</AlertTitle>
        <AlertDescription>goodfolk posts scheduled shares from your own LinkedIn or X, so connect one first.</AlertDescription>
        <div className="col-start-2 mt-2">
          <Button size="sm" variant="outline" render={<Link href="/connections" />} nativeButton={false}>
            Connect accounts
          </Button>
        </div>
      </Alert>
    );
  }

  return (
    <>
      {failed.map((item) => (
        <FailedItem key={item.id} item={item} onEdit={() => openEdit(item)} />
      ))}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <section className="flex flex-col gap-3">
          <h2 className="font-eyebrow text-xs text-muted-foreground">Starting points</h2>
          {posts.length === 0 && <p className="text-sm text-muted-foreground">Your team hasn&apos;t posted anything to share yet.</p>}
          {posts.map((post) => {
            const nets = (["linkedin", "twitter"] as const).filter((n) => textFor(post, n));
            return (
              <Card key={post.id} size="sm">
                <CardHeader>
                  <CardTitle>{post.title}</CardTitle>
                  <CardDescription className="flex items-center gap-2">
                    {nets.map((n) => (
                      <span key={n} className="inline-flex items-center gap-1">
                        <NetworkIcon network={n} className="size-3" />
                        {planned.has(`${post.id}:${n}`) ? "Planned" : post.shared.includes(n) ? "Shared" : "Not yet"}
                      </span>
                    ))}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button size="sm" variant="outline" onClick={() => openNew(post)}>
                    <CalendarPlus />
                    Plan it
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-eyebrow text-xs text-muted-foreground">The next seven days</h2>
          <Card>
            <CardContent className="flex flex-col divide-y">
              {!mounted
                ? days.map((_, i) => <div key={i} className="h-14" />)
                : days.map((day) => {
                    const items = upcoming.filter((s) => dayKey(new Date(s.scheduledFor)) === dayKey(day));
                    return (
                      <div key={dayKey(day)} className="flex gap-4 py-3 first:pt-0 last:pb-0">
                        <div className="w-12 shrink-0">
                          <div className="font-score text-2xl leading-none">{day.getDate()}</div>
                          <div className="font-score text-xs text-muted-foreground uppercase">{day.toLocaleDateString([], { weekday: "short" })}</div>
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                          {items.length === 0 && <span className="py-1.5 text-sm text-muted-foreground">Open</span>}
                          {items.map((item) => (
                            <ScheduledItem key={item.id} item={item} onEdit={() => openEdit(item)} />
                          ))}
                        </div>
                      </div>
                    );
                  })}
            </CardContent>
          </Card>
        </section>
      </div>

      {draft && <ScheduleDialog draft={draft} connected={connected} onClose={() => setDraft(null)} />}
    </>
  );
}

function textFor(post: Post, network: Network) {
  return (network === "linkedin" ? post.linkedinText : post.xText) ?? "";
}

function ScheduledItem({ item, onEdit }: { item: Scheduled; onEdit: () => void }) {
  const [pending, start] = useTransition();
  const done = item.status === "posted";
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-background/60 px-3 py-2">
      <NetworkIcon network={item.network} className="size-3.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold">{item.title}</div>
        <div className="truncate text-xs text-muted-foreground">{item.text}</div>
      </div>
      {done ? (
        <Badge variant="go">
          <Check />
          Posted
        </Badge>
      ) : (
        <>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums">
            <Clock className="size-3" />
            {timeLabel(new Date(item.scheduledFor))}
          </span>
          <Button variant="ghost" size="icon-sm" aria-label="Edit" onClick={onEdit} disabled={pending || item.status === "posting"}>
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Remove"
            disabled={pending || item.status === "posting"}
            onClick={() => start(async () => void (await cancelScheduled(item.id)))}
          >
            <Trash2 />
          </Button>
        </>
      )}
    </div>
  );
}

function FailedItem({ item, onEdit }: { item: Scheduled; onEdit: () => void }) {
  const [pending, start] = useTransition();
  const { label } = networks[item.network];
  // It may have gone out, so posting again is offered, but not as the obvious next step.
  const unsure = isUnconfirmed(item.error);
  return (
    <Alert className="border-stop/40">
      <AlertTriangle className="text-destructive" />
      <AlertTitle>
        {unsure ? (
          <>
            We couldn&apos;t confirm your {label} post for &ldquo;{item.title}&rdquo; went out
          </>
        ) : (
          <>
            Your {label} post for &ldquo;{item.title}&rdquo; didn&apos;t go out
          </>
        )}
      </AlertTitle>
      <AlertDescription>
        <p>{item.error}</p>
        <p className="mt-1 line-clamp-2 italic">&ldquo;{item.text}&rdquo;</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={unsure ? "outline" : "go"}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await postScheduledNow(item.id);
                if (result.ok) toast.success(`Posted to ${label}`);
                else toast.error(result.error);
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <Send />}
            {unsure ? "Not on my profile, post it" : "Post it now"}
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={onEdit}>
            Edit and reschedule
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => void (await cancelScheduled(item.id)))}>
            Discard
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}

function ScheduleDialog({ draft, connected, onClose }: { draft: Draft; connected: Network[]; onClose: () => void }) {
  const [network, setNetwork] = useState<Network>(draft.network);
  const [text, setText] = useState(draft.text);
  const [when, setWhen] = useState(draft.when);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const nets = (["linkedin", "twitter"] as const).filter((n) => connected.includes(n));
  const xCount = network === "twitter" ? [...text].length + (draft.post.linkUrl ? 24 : 0) : null;

  function switchNetwork(next: Network) {
    // Keep what they wrote; start from the suggested text only if they haven't touched it.
    if (text === textFor(draft.post, network)) setText(textFor(draft.post, next));
    setNetwork(next);
  }

  function save() {
    setError(null);
    start(async () => {
      const result = await scheduleShare({ id: draft.id, postId: draft.post.id, network, text, scheduledFor: new Date(when).toISOString() });
      if (!result.ok) return setError(result.error);
      toast.success(`Scheduled for ${new Date(when).toLocaleString([], { weekday: "long", hour: "numeric", minute: "2-digit" })}`);
      onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{draft.post.title}</DialogTitle>
          <DialogDescription>Make it sound like you. goodfolk posts it from your account at the time you pick.</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          {nets.length > 1 && !draft.id && (
            <Tabs value={network} onValueChange={(v) => switchNetwork(v as Network)}>
              <TabsList>
                {nets.map((n) => (
                  <TabsTrigger key={n} value={n}>
                    <NetworkIcon network={n} className="size-3.5" />
                    {networks[n].label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
          <Field>
            <FieldLabel htmlFor="plan-text">Your words</FieldLabel>
            <Textarea id="plan-text" className="min-h-32" value={text} onChange={(e) => setText(e.target.value)} />
            {xCount !== null && (
              <FieldDescription className={cn("tabular-nums", xCount > 280 && "font-bold text-destructive")}>
                {xCount} / 280{draft.post.linkUrl && ", including the link"}
              </FieldDescription>
            )}
          </Field>
          <Field>
            <FieldLabel htmlFor="plan-when">When</FieldLabel>
            <Input id="plan-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            <FieldDescription>Your time zone. Weekday mornings tend to do best.</FieldDescription>
          </Field>
          {error && <FieldError>{error}</FieldError>}
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="go" disabled={pending || !text.trim() || !when || (xCount ?? 0) > 280} onClick={save}>
            {pending ? <Loader2 className="animate-spin" /> : <CalendarPlus />}
            {draft.id ? "Reschedule" : "Schedule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
