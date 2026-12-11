"use client";

import { useActionState, useTransition } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { networks, type Network } from "@/lib/networks";
import { disconnect, saveLinkedinUrl } from "../actions";

export function ConnectButtons({ network, connected }: { network: Network; connected: boolean }) {
  const [pending, startTransition] = useTransition();
  const { label } = networks[network];
  return (
    <div className="flex items-center gap-2">
      <Button
        variant={connected ? "outline" : "default"}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            // Better Auth runs the OAuth flow and stores the tokens on this user's account.
            await authClient.linkSocial({ provider: network, callbackURL: "/connections", errorCallbackURL: "/connections" });
          })
        }
      >
        {connected ? "Reconnect" : `Connect ${label}`}
      </Button>
      {connected && (
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await disconnect(network);
              toast.success(`Disconnected ${label}`);
            })
          }
        >
          Disconnect
        </Button>
      )}
    </div>
  );
}

// LinkedIn's sign-in doesn't share the profile link, and analytics needs it to read likes,
// comments, and followers.
export function LinkedinUrlForm({ current }: { current: string }) {
  const [error, action, pending] = useActionState(async (prev: string | null, form: FormData) => {
    const next = await saveLinkedinUrl(prev, form);
    if (!next) toast.success("Saved your LinkedIn profile");
    return next;
  }, null);
  return (
    <form action={action} className="px-(--card-spacing) pb-(--card-spacing)">
      <Field>
        <FieldLabel htmlFor="linkedinUrl">Your profile link</FieldLabel>
        <div className="flex gap-2">
          <Input id="linkedinUrl" name="linkedinUrl" defaultValue={current} placeholder="https://www.linkedin.com/in/your-name" />
          <Button type="submit" variant="outline" disabled={pending}>
            Save
          </Button>
        </div>
        {error ? <FieldError>{error}</FieldError> : <FieldDescription>For your likes, comments, and follower numbers on Analytics.</FieldDescription>}
      </Field>
    </form>
  );
}
