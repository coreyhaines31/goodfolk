"use client";

import { useActionState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { NetworkIcon } from "@/components/network-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Network } from "@/lib/networks";
import { saveMessaging, saveNiche, unhideAuthor, type SettingsResult } from "./actions";

function Result({ result }: { result: SettingsResult }) {
  if (!result) return null;
  return result.ok ? <p className="text-sm text-muted-foreground">{result.message}</p> : <FieldError>{result.message}</FieldError>;
}

export function MessagingForm({
  initial,
  generator,
}: {
  initial: { companyDescription: string; audience: string; talkingPoints: string; avoidTopics: string };
  generator: string;
}) {
  const [result, action, pending] = useActionState(saveMessaging, null);
  return (
    <form action={action} id="messaging">
      <Card>
        <CardHeader>
          <CardTitle className="font-display">Company messaging</CardTitle>
          <CardDescription>Everyone&apos;s suggested pillars and post ideas stay on this message. Teammates never see this page.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="companyDescription">What we do</FieldLabel>
              <Textarea id="companyDescription" name="companyDescription" defaultValue={initial.companyDescription} placeholder="We help small teams run payroll in minutes, without an accountant." />
            </Field>
            <Field>
              <FieldLabel htmlFor="audience">Who it&apos;s for</FieldLabel>
              <Input id="audience" name="audience" defaultValue={initial.audience} placeholder="Owners of businesses with 5 to 50 people" />
            </Field>
            <Field>
              <FieldLabel htmlFor="talkingPoints">Key talking points</FieldLabel>
              <Textarea id="talkingPoints" name="talkingPoints" className="min-h-24" defaultValue={initial.talkingPoints} placeholder={"Payroll takes two minutes, not two hours\nNo hidden fees, ever"} />
              <FieldDescription>One per line.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="avoidTopics">Topics to avoid</FieldLabel>
              <Textarea id="avoidTopics" name="avoidTopics" defaultValue={initial.avoidTopics} placeholder={"Pricing details\nUnreleased features"} />
              <FieldDescription>One per line. Ideas that mention these are left out.</FieldDescription>
            </Field>
            <Result result={result} />
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-between gap-2">
          <span className="text-xs text-muted-foreground">Ideas written by: {generator}</span>
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Save messaging
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

export function NicheForm({
  initial,
  sources,
  example,
}: {
  initial: { nicheTopics: string; nicheKeywords: string; watchedAccounts: string };
  sources: string;
  example: boolean;
}) {
  const [result, action, pending] = useActionState(saveNiche, null);
  return (
    <form action={action} id="niche">
      <Card>
        <CardHeader>
          <CardTitle className="font-display">Discover niche</CardTitle>
          <CardDescription>What Discover searches for. It shows posts in this niche that did far better than their author&apos;s usual.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="nicheTopics">Topics</FieldLabel>
              <Textarea id="nicheTopics" name="nicheTopics" defaultValue={initial.nicheTopics} placeholder={"Employee advocacy\nB2B marketing"} />
              <FieldDescription>One per line. Teammates filter the feed by these.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="nicheKeywords">Keywords</FieldLabel>
              <Textarea id="nicheKeywords" name="nicheKeywords" defaultValue={initial.nicheKeywords} placeholder={"payroll\nsmall business hiring"} />
              <FieldDescription>Extra search terms, one per line.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="watchedAccounts">Accounts to follow</FieldLabel>
              <Textarea id="watchedAccounts" name="watchedAccounts" defaultValue={initial.watchedAccounts} placeholder={"@someone_on_x\nhttps://www.linkedin.com/in/someone"} />
              <FieldDescription>An @handle for X or a linkedin.com profile link, one per line.</FieldDescription>
            </Field>
            <Result result={result} />
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            Source: {sources}
            {example && ". Set X_BEARER_TOKEN or TREG_API_KEY for real posts."}
          </span>
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Save and refresh
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

export function HiddenAuthors({ authors }: { authors: { key: string; name: string; network: string | null }[] }) {
  const [pending, start] = useTransition();
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Hidden from Discover</CardTitle>
        <CardDescription>Posts from these authors don&apos;t show in anyone&apos;s feed.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        {authors.map((a) => (
          <div key={a.key} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
            {a.network && <NetworkIcon network={a.network as Network} className="size-3.5" />}
            <span className="flex-1 truncate text-sm">{a.name}</span>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(() => unhideAuthor(a.key))}>
              Show again
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
