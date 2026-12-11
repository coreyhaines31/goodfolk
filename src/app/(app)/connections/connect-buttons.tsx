"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { networks, type Network } from "@/lib/networks";
import { disconnect } from "../actions";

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
