"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { invite, resendSignInLink } from "../actions";

export function InviteForm() {
  const [message, action, pending] = useActionState(invite, null);
  return (
    <form action={action} className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Input name="name" placeholder="Name" required className="flex-1" />
        <Input name="email" type="email" placeholder="Email" required className="flex-1" />
        <select name="role" className="rounded-md border bg-background px-3 text-sm">
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
        <Button type="submit" disabled={pending}>Invite</Button>
      </div>
      {message && <p className="text-sm text-muted-foreground">{message}</p>}
    </form>
  );
}

export function ResendLinkButton({ email }: { email: string }) {
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <button
      className="text-sm text-muted-foreground underline"
      disabled={pending || sent}
      onClick={() =>
        startTransition(async () => {
          await resendSignInLink(email);
          setSent(true);
        })
      }
    >
      {sent ? "Link sent" : "Email sign-in link"}
    </button>
  );
}
