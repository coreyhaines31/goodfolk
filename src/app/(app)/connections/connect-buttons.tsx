"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import type { Network } from "@/lib/networks";
import { disconnect } from "../actions";

export function ConnectButtons({ network, connected }: { network: Network; connected: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex items-center gap-3">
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
        {connected ? "Reconnect" : "Connect"}
      </Button>
      {connected && (
        <button
          className="text-sm text-muted-foreground underline"
          disabled={pending}
          onClick={() => startTransition(() => disconnect(network))}
        >
          Disconnect
        </button>
      )}
    </div>
  );
}
