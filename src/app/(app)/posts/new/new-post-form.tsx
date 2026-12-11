"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { NetworkIcon } from "@/components/network-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { createPost } from "../../actions";

export function NewPostForm() {
  const [error, action, pending] = useActionState(createPost, null);
  const [link, setLink] = useState("");
  const [xText, setXText] = useState("");
  const xCount = [...xText].length + (link ? 24 : 0);

  return (
    <form action={action}>
      <Card>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="title">Title</FieldLabel>
              <Input id="title" name="title" required placeholder="Launch: v2 is live" />
              <FieldDescription>Only your team sees this.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="linkUrl">Link</FieldLabel>
              <Input id="linkUrl" name="linkUrl" type="url" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
              <FieldDescription>Optional. Added to both posts.</FieldDescription>
            </Field>
            <FieldSeparator>Suggested text</FieldSeparator>
            <Field>
              <FieldLabel htmlFor="linkedinText">
                <NetworkIcon network="linkedin" className="size-3.5" />
                LinkedIn
              </FieldLabel>
              <Textarea id="linkedinText" name="linkedinText" className="min-h-32" placeholder="Share the story behind it. LinkedIn rewards a few short paragraphs." />
            </Field>
            <Field>
              <FieldLabel htmlFor="xText">
                <NetworkIcon network="twitter" className="size-3.5" />X
              </FieldLabel>
              <Textarea id="xText" name="xText" className="min-h-20" placeholder="One punchy line." value={xText} onChange={(e) => setXText(e.target.value)} />
              <FieldDescription className={cn("tabular-nums", xCount > 280 && "text-destructive")}>
                {xCount} / 280{link && ", including the link"}
              </FieldDescription>
            </Field>
            <FieldSeparator />
            <Field>
              <FieldLabel htmlFor="notes">Notes for the team</FieldLabel>
              <Textarea id="notes" name="notes" className="min-h-16" placeholder="Context, talking points, or what not to say." />
              <FieldDescription>Optional. Shown above the post in everyone&apos;s feed.</FieldDescription>
            </Field>
            {error && <FieldError>{error}</FieldError>}
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end gap-2 border-t pt-4 pb-4">
          <Button variant="outline" render={<Link href="/" />}>
            Cancel
          </Button>
          <Button type="submit" variant="go" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Publish to team
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
