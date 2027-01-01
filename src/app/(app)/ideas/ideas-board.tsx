"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Loader2, MoreHorizontal, PenLine, Pencil, Plus, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { NetworkIcon } from "@/components/network-icon";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { networks, type Network } from "@/lib/networks";
import { addPillar, dismissIdea, draftFromIdea, refreshIdeas, removePillar, saveProfile, suggestPillars, updatePillar } from "./actions";

type Idea = { id: string; network: Network; angle: string; hook: string; text: string; generator: string };
type Pillar = { id: string; name: string; description: string | null; ideas: Idea[] };
type Suggestion = { name: string; description: string };

const MAX_PILLARS = 5;

export function ProfileForm({ initial, messagingSet, isAdmin }: { initial: { role: string; interests: string }; messagingSet: boolean; isAdmin: boolean }) {
  const [result, action, pending] = useActionState(saveProfile, null);
  return (
    <form action={action}>
      <Card size="sm">
        <CardHeader>
          <CardTitle>About you</CardTitle>
          <CardDescription>
            Your pillars and ideas fit your role and interests, plus how the company talks about itself.
            {!messagingSet &&
              (isAdmin ? (
                <>
                  {" "}
                  <Link href="/settings#messaging" className="font-medium text-foreground underline underline-offset-4">
                    Add company messaging
                  </Link>{" "}
                  to keep everyone on message.
                </>
              ) : (
                " Your admin hasn't added company messaging yet."
              ))}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 sm:grid-cols-[1fr_1.5fr]">
            <Field>
              <FieldLabel htmlFor="role">Your role</FieldLabel>
              <Input id="role" name="role" defaultValue={initial.role} placeholder="Account executive" />
            </Field>
            <Field>
              <FieldLabel htmlFor="interests">What you care about</FieldLabel>
              <Textarea id="interests" name="interests" className="min-h-9" rows={1} defaultValue={initial.interests} placeholder="Pricing psychology, coaching new reps, trail running" />
              <FieldDescription>Separate with commas.</FieldDescription>
            </Field>
          </FieldGroup>
          {result && !result.ok && <FieldError className="mt-2">{result.message}</FieldError>}
        </CardContent>
        <CardFooter className="justify-end gap-2">
          {result?.ok && <span className="text-xs text-muted-foreground">{result.message}</span>}
          <Button type="submit" size="sm" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Save
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

export function PillarBoard({ pillars, hasProfile }: { pillars: Pillar[]; hasProfile: boolean }) {
  const [suggestions, setSuggestions] = useState<{ generator: string; pillars: Suggestion[] } | null>(null);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const full = pillars.length >= MAX_PILLARS;

  function suggest() {
    setError(null);
    start(async () => {
      const result = await suggestPillars();
      setSuggestions({ generator: result.generator === "ai" ? "AI" : "the built-in generator", pillars: result.pillars });
    });
  }

  function add(pillar: Suggestion) {
    setError(null);
    start(async () => {
      const message = await addPillar(pillar);
      if (message) return setError(message);
      setSuggestions((s) => s && { ...s, pillars: s.pillars.filter((p) => p.name !== pillar.name) });
      setCustom("");
    });
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-eyebrow text-xs text-muted-foreground">
          Your pillars · {pillars.length} of {MAX_PILLARS}
        </h2>
        {pillars.length > 0 && pillars.length < 3 && <span className="text-xs text-muted-foreground">Three or more keeps things fresh.</span>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (custom.trim()) add({ name: custom, description: "" });
            }}
          >
            <Input aria-label="New pillar" placeholder="Add your own pillar" className="h-7 w-48" value={custom} onChange={(e) => setCustom(e.target.value)} disabled={full} />
            <Button type="submit" size="sm" variant="outline" disabled={pending || full || !custom.trim()}>
              <Plus />
              Add
            </Button>
          </form>
          <Button size="sm" onClick={suggest} disabled={pending || full}>
            {pending && !suggestions ? <Loader2 className="animate-spin" /> : <Sparkles />}
            Suggest pillars
          </Button>
        </div>
      </div>
      {error && <FieldError>{error}</FieldError>}

      {suggestions && !full && (
        <Card size="sm" className="bg-muted/40">
          <CardHeader>
            <CardTitle>Suggested for you</CardTitle>
            <CardDescription>From your role, interests and company messaging, by {suggestions.generator}. Add the ones that fit.</CardDescription>
            <CardAction>
              <Button variant="ghost" size="icon-sm" aria-label="Close suggestions" onClick={() => setSuggestions(null)}>
                <X />
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {suggestions.pillars.length === 0 && <p className="text-sm text-muted-foreground">No more suggestions. Add your own above.</p>}
            {suggestions.pillars.map((s) => (
              <div key={s.name} className="flex items-start gap-3 rounded-lg border bg-card px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">{s.name}</div>
                  <div className="text-xs text-muted-foreground">{s.description}</div>
                </div>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => add(s)}>
                  <Plus />
                  Add
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {pillars.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Sparkles />
            </EmptyMedia>
            <EmptyTitle>No pillars yet</EmptyTitle>
            <EmptyDescription>
              {hasProfile ? "Suggest a few from your role and interests, or add your own." : "Tell us your role and what you care about, then suggest a few pillars."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        pillars.map((p) => <PillarCard key={p.id} pillar={p} />)
      )}
    </section>
  );
}

function PillarCard({ pillar }: { pillar: Pillar }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save(form: FormData) {
    start(async () => {
      const message = await updatePillar(pillar.id, { name: String(form.get("name")), description: String(form.get("description") ?? "") });
      if (message) return setError(message);
      setError(null);
      setEditing(false);
    });
  }

  return (
    <Card>
      <CardHeader>
        {editing ? (
          <form action={save} className="flex flex-col gap-2">
            <Input name="name" aria-label="Pillar name" defaultValue={pillar.name} autoFocus />
            <Input name="description" aria-label="What it's about" defaultValue={pillar.description ?? ""} placeholder="What it's about (optional)" />
            {error && <FieldError>{error}</FieldError>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={pending}>
                Save
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <>
            <CardTitle className="font-display text-base">{pillar.name}</CardTitle>
            {pillar.description && <CardDescription>{pillar.description}</CardDescription>}
          </>
        )}
        {!editing && (
          <CardAction className="flex items-center gap-1">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => start(() => refreshIdeas(pillar.id))}>
              <RefreshCw className={pending ? "animate-spin" : undefined} />
              New ideas
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Pillar actions" />}>
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setEditing(true)}>
                  <Pencil />
                  Edit pillar
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() =>
                    start(async () => {
                      await removePillar(pillar.id);
                      toast(`Removed "${pillar.name}"`);
                    })
                  }
                >
                  <Trash2 />
                  Remove pillar
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-2">
        {pillar.ideas.length === 0 && <p className="text-sm text-muted-foreground">No open ideas. Get new ones with the button above.</p>}
        {pillar.ideas.map((idea) => (
          <IdeaCard key={idea.id} idea={idea} />
        ))}
      </CardContent>
      {pillar.ideas[0] && (
        <CardFooter>
          <span className="text-xs text-muted-foreground">Written by {pillar.ideas[0].generator}</span>
        </CardFooter>
      )}
    </Card>
  );
}

function IdeaCard({ idea }: { idea: Idea }) {
  const [pending, start] = useTransition();
  const [drafting, startDraft] = useTransition();
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-background/60 p-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <NetworkIcon network={idea.network} className="size-3.5" />
        {networks[idea.network].label}
        <span className="font-eyebrow text-[10px]">· {idea.angle}</span>
      </div>
      <div className="text-sm font-bold">{idea.hook}</div>
      <p className="line-clamp-4 text-xs whitespace-pre-line text-muted-foreground">{idea.text}</p>
      <div className="mt-auto flex items-center gap-1 pt-1">
        <Button size="sm" disabled={drafting} onClick={() => startDraft(() => draftFromIdea(idea.id))}>
          {drafting ? <Loader2 className="animate-spin" /> : <PenLine />}
          Make it a draft
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(() => dismissIdea(idea.id))}>
          <X />
          Dismiss
        </Button>
      </div>
    </div>
  );
}
