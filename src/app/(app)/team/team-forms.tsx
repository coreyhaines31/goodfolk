"use client";

import { useActionState, useState } from "react";
import { Loader2, Mail, MoreHorizontal, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { invite, removeMember, resendSignInLink, type InviteResult } from "../actions";

const roles = [
  { value: "member", label: "Member" },
  { value: "admin", label: "Admin" },
];

export function InviteDialog() {
  const [open, setOpen] = useState(false);
  const [result, action, pending] = useActionState<InviteResult | null, FormData>(async (prev, form) => {
    const next = await invite(prev, form);
    if (next.ok) {
      toast.success(next.message);
      setOpen(false);
    }
    return next;
  }, null);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <UserPlus />
        Invite teammate
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form action={action} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Invite a teammate</DialogTitle>
            <DialogDescription>They&apos;ll get an email with a link to sign in.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="invite-name">Name</FieldLabel>
              <Input id="invite-name" name="name" required placeholder="Ana Li" />
            </Field>
            <Field>
              <FieldLabel htmlFor="invite-email">Work email</FieldLabel>
              <Input id="invite-email" name="email" type="email" required placeholder="ana@company.com" />
            </Field>
            <Field>
              <FieldLabel>Role</FieldLabel>
              <Select name="role" items={roles} defaultValue="member">
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {result && !result.ok && <FieldError>{result.message}</FieldError>}
          </FieldGroup>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
            <Button type="submit" variant="go" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Send invite
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MemberMenu({ userId, email, name }: { userId: string; email: string; name: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${email}`} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={async () => {
            await resendSignInLink(userId);
            toast.success(`Sign-in link sent to ${email}`);
          }}
        >
          <Mail />
          Email sign-in link
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={async () => {
            if (!confirm(`Remove ${name} from the team? Their past shares stay on the record.`)) return;
            const result = await removeMember(userId);
            if (result.ok) toast.success(`Removed ${name}`);
            else toast.error(result.message);
          }}
        >
          <UserMinus />
          Remove from team
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
