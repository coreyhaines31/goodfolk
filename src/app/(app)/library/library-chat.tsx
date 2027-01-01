"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowUp, Loader2, MessageSquareText, NotebookPen, Search, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { NetworkIcon } from "@/components/network-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { kindLabels } from "@/lib/library/search";
import { networks } from "@/lib/networks";
import { askLibrary, draftFromChat, type ChatAnswer } from "./actions";

type Turn = { id: number; question: string; answer?: ChatAnswer; error?: string };

const examples = ["Write me a post about the new feature", "What are our talking points?", "Draft a tweet about our latest launch"];

function ModeBadge({ mode, label }: { mode: ChatAnswer["mode"]; label: string }) {
  return (
    <Badge variant={mode === "ai" ? "secondary" : "outline"}>
      {mode === "ai" ? <Sparkles /> : <Search />}
      {label}
    </Badge>
  );
}

function Answer({ question, answer }: { question: string; answer: ChatAnswer }) {
  const [pending, start] = useTransition();
  const draft = answer.draft ?? { network: "linkedin" as const, text: answer.answer };
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <ModeBadge mode={answer.mode} label={answer.modeLabel} />
      </div>
      {answer.note && <p className="text-xs text-muted-foreground">{answer.note}</p>}
      <p className="whitespace-pre-line">{answer.answer}</p>
      {answer.draft && (
        <div className="rounded-md bg-muted p-2.5">
          <div className="font-eyebrow mb-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <NetworkIcon network={answer.draft.network} className="size-3" />
            {networks[answer.draft.network].label} draft
          </div>
          <p className="whitespace-pre-line">{answer.draft.text}</p>
        </div>
      )}
      {answer.cited.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="font-eyebrow text-[11px] text-muted-foreground">Used from the library</span>
          <ol className="flex flex-col gap-0.5">
            {answer.cited.map((c, i) => (
              <li key={c.id} className="flex items-baseline gap-1.5 text-xs">
                <span className="text-muted-foreground tabular-nums">{i + 1}.</span>
                <Link href={`/library/${c.id}`} className="font-medium underline-offset-4 hover:underline">
                  {c.title}
                </Link>
                <span className="shrink-0 text-muted-foreground">{kindLabels[c.kind]}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {(answer.draft || answer.cited.length > 0) && (
      <div className="flex justify-end">
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              try {
                await draftFromChat({ question, network: draft.network, text: draft.text, cited: answer.cited.map((c) => c.id) });
              } catch (err) {
                // redirect() throws to navigate; anything else is a real failure.
                if ((err as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw err;
                toast.error("Couldn't make the draft. Try again.");
              }
            })
          }
        >
          {pending ? <Loader2 className="animate-spin" /> : <NotebookPen />}
          Make it a draft
        </Button>
      </div>
      )}
    </div>
  );
}

// Ask the library. Answers come from the items the person can see; each says which mode wrote it.
export function LibraryChat({ mode, ai, isAdmin, empty }: { mode: string; ai: boolean; isAdmin: boolean; empty: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);

  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [turns]);

  function ask(question: string) {
    const q = question.trim();
    if (!q || pending) return;
    const id = ++nextId.current;
    setTurns((t) => [...t, { id, question: q }]);
    setInput("");
    start(async () => {
      try {
        const result = await askLibrary(q);
        setTurns((t) => t.map((x) => (x.id === id ? ("error" in result ? { ...x, error: result.error } : { ...x, answer: result }) : x)));
      } catch {
        setTurns((t) => t.map((x) => (x.id === id ? { ...x, error: "Something went wrong. Try again." } : x)));
      }
    });
  }

  return (
    <Card className="lg:max-h-[calc(100svh-2rem)]">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display">
          <MessageSquareText className="size-4" />
          Ask the library
        </CardTitle>
        <CardDescription>
          {ai ? (
            <>Answers use the items you can see and your company messaging, and link to what they used.</>
          ) : (
            <>
              AI isn&apos;t set up, so answers come from searching the items you can see, with a template draft.
              {isAdmin && " Set AI_GATEWAY_API_KEY for AI answers."}
            </>
          )}
        </CardDescription>
        <div>
          <ModeBadge mode={ai ? "ai" : "builtin"} label={mode} />
        </div>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        {turns.length === 0 ? (
          <div className="flex flex-col gap-2">
            <span className="text-xs text-muted-foreground">{empty ? "Add items to the library, then try:" : "Try:"}</span>
            {examples.map((e) => (
              <Button key={e} size="sm" variant="ghost" className="h-auto justify-start py-1.5 text-left whitespace-normal" disabled={pending} onClick={() => ask(e)}>
                {e}
              </Button>
            ))}
          </div>
        ) : (
          turns.map((t) => (
            <div key={t.id} className="flex flex-col gap-2">
              <p className="self-end rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">{t.question}</p>
              {t.answer ? (
                <Answer question={t.question} answer={t.answer} />
              ) : t.error ? (
                <p className="text-sm text-destructive">{t.error}</p>
              ) : (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  Reading the library…
                </p>
              )}
            </div>
          ))
        )}
        <div ref={end} />
      </CardContent>
      <CardFooter>
        <form
          className="flex w-full items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
        >
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                ask(input);
              }
            }}
            maxLength={500}
            rows={2}
            placeholder="Write me a post about…"
            aria-label="Ask the library"
            className="min-h-10 resize-none"
          />
          <Button type="submit" size="icon" disabled={pending || !input.trim()} aria-label="Ask">
            {pending ? <Loader2 className="animate-spin" /> : <ArrowUp />}
          </Button>
        </form>
      </CardFooter>
    </Card>
  );
}
