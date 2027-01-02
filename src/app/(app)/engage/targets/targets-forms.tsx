"use client";

import { useActionState, useState, useTransition } from "react";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { NetworkIcon } from "@/components/network-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { Network } from "@/lib/networks";
import { cn } from "@/lib/utils";
import { addTargets, refreshTargets, removeTarget } from "../actions";

const kindLabel = { target: "Target account", prospect: "Prospect" };

export function AddTargetsForm() {
  const [result, action, pending] = useActionState(addTargets, null);
  const [kind, setKind] = useState<"target" | "prospect">("prospect");
  return (
    <form action={action}>
      <Card>
        <CardHeader>
          <CardTitle className="font-display">Add accounts</CardTitle>
          <CardDescription>Prospects are people you want to reach. Target accounts are voices in your niche worth being seen around.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <input type="hidden" name="kind" value={kind} />
            <Tabs value={kind} onValueChange={(v) => setKind(v as "target" | "prospect")}>
              <TabsList>
                <TabsTrigger value="prospect">Prospects</TabsTrigger>
                <TabsTrigger value="target">Target accounts</TabsTrigger>
              </TabsList>
            </Tabs>
            <Field>
              <FieldLabel htmlFor="accounts">Accounts</FieldLabel>
              <Textarea id="accounts" name="accounts" required placeholder={"@someone_on_x\nhttps://www.linkedin.com/in/someone"} />
              <FieldDescription>An @handle for X or a linkedin.com profile or company link, one per line.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="note">Note (optional)</FieldLabel>
              <Input id="note" name="note" placeholder="Head of Ops at Acme, in our pipeline" />
            </Field>
            {result && (result.ok ? <p className="text-sm text-muted-foreground">{result.message}</p> : <FieldError>{result.message}</FieldError>)}
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Add {kind === "prospect" ? "prospects" : "target accounts"}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

type Target = {
  id: string;
  kind: "target" | "prospect";
  network: Network;
  handle: string;
  note: string | null;
  posts: number;
  status: { kind: string; text: string };
};

const display = (t: Target) => (t.network === "twitter" ? `@${t.handle}` : t.handle.replace(/^https:\/\/www\./, ""));

export function TargetList({ targets }: { targets: Target[] }) {
  const [pending, start] = useTransition();
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>On the list</CardTitle>
        <CardDescription>
          {targets.length === 0 ? "No accounts yet. Engage uses Discover's niche until you add some." : `${targets.length} ${targets.length === 1 ? "account" : "accounts"}. Read once a day.`}
        </CardDescription>
        {targets.length > 0 && (
          <CardAction>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const { fetched } = await refreshTargets();
                  toast.success(`Found ${fetched} recent ${fetched === 1 ? "post" : "posts"}`);
                })
              }
            >
              <RefreshCw className={pending ? "animate-spin" : undefined} />
              Read now
            </Button>
          </CardAction>
        )}
      </CardHeader>
      {targets.length > 0 && (
        <CardContent className="flex flex-col divide-y">
          {targets.map((t) => (
            <div key={t.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
              <NetworkIcon network={t.network} className="size-3.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="truncate text-sm font-bold">{display(t)}</span>
                  <Badge variant="outline" className="font-normal">
                    {kindLabel[t.kind]}
                  </Badge>
                </div>
                <p className={cn("truncate text-xs text-muted-foreground", t.status.kind === "error" && "text-destructive", t.status.kind === "needs-key" && "text-caution-text")}>
                  {[t.note, t.status.text, t.status.kind === "ok" && t.posts ? `${t.posts} recent ${t.posts === 1 ? "post" : "posts"}` : null].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Button size="icon-sm" variant="ghost" aria-label={`Remove ${display(t)}`} disabled={pending} onClick={() => start(() => removeTarget(t.id))}>
                <Trash2 />
              </Button>
            </div>
          ))}
        </CardContent>
      )}
    </Card>
  );
}
