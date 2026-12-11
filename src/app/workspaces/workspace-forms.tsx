"use client";

import { useActionState, useTransition } from "react";
import { ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createWorkspace, switchWorkspace } from "./actions";

export function CreateWorkspaceForm() {
  const [error, action, pending] = useActionState(createWorkspace, null);
  return (
    <form action={action}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="workspace-name">Workspace name</FieldLabel>
          <Input id="workspace-name" name="name" required placeholder="Acme" autoComplete="organization" />
        </Field>
        {error && <FieldError>{error}</FieldError>}
        <Button type="submit" variant="go" className="w-full" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          Create workspace
        </Button>
      </FieldGroup>
    </form>
  );
}

export function SwitchButton({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" className="w-full justify-between" disabled={pending} onClick={() => start(() => switchWorkspace(id))}>
      {name}
      {pending ? <Loader2 className="animate-spin" /> : <ChevronRight />}
    </Button>
  );
}
