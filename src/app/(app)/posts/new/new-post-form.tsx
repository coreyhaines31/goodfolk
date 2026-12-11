"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createPost } from "../../actions";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <Label className="flex flex-col items-start gap-1.5">
      <span>
        {label} {hint && <span className="font-normal text-muted-foreground">· {hint}</span>}
      </span>
      {children}
    </Label>
  );
}

export function NewPostForm() {
  const [error, action, pending] = useActionState(createPost, null);
  return (
    <form action={action} className="space-y-5">
      <Field label="Title" hint="Only your team sees this">
        <Input name="title" required placeholder="Launch: v2 is live" />
      </Field>
      <Field label="Link" hint="Optional. Added to both posts.">
        <Input name="linkUrl" type="url" placeholder="https://" />
      </Field>
      <Field label="Suggested LinkedIn text">
        <Textarea name="linkedinText" rows={6} />
      </Field>
      <Field label="Suggested X text" hint="Up to 256 characters when there's a link">
        <Textarea name="xText" rows={3} />
      </Field>
      <Field label="Notes for the team" hint="Optional. Context, talking points, what not to say.">
        <Textarea name="notes" rows={2} />
      </Field>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Publishing…" : "Publish to team"}</Button>
    </form>
  );
}
