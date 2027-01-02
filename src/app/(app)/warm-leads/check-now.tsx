"use client";

import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { checkEngagersNow } from "./actions";

export function CheckNowButton() {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          try {
            const { posts, found, errors, rateLimited, skipped } = await checkEngagersNow();
            if (skipped) toast.error("No engager source is connected yet. The page says what's needed.");
            else if (rateLimited.length) toast.error("X or Treg is rate limiting goodfolk. The rest will be read on the next daily run.");
            else if (errors) toast.error("Some posts couldn't be read. The details are at the top of the page.");
            else if (posts === 0) toast("Every recent post was checked in the last hour.");
            else toast.success(`Checked ${posts} ${posts === 1 ? "post" : "posts"}, found ${found} ${found === 1 ? "engagement" : "engagements"}`);
          } catch {
            toast.error("Checking failed. Try again in a minute.");
          }
        })
      }
    >
      <RefreshCw className={pending ? "animate-spin" : undefined} />
      Check now
    </Button>
  );
}
