"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, ExternalLink, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { networks, type Network } from "@/lib/networks";
import { postToNetwork, recordComposerShare } from "./actions";

export function ShareForm(props: {
  postId: string;
  network: Network;
  initialText: string;
  linkUrl: string | null;
  canPostDirectly: boolean;
  alreadyShared: boolean;
}) {
  const { postId, network, linkUrl, canPostDirectly, alreadyShared } = props;
  const { label, composerUrl } = networks[network];
  const router = useRouter();
  const [text, setText] = useState(props.initialText);
  const [pending, startTransition] = useTransition();

  // X counts every link as 23 characters, plus the space before it.
  const xCount = network === "twitter" ? [...text].length + (linkUrl ? 24 : 0) : null;
  const tooLong = xCount !== null && xCount > 280;

  function post() {
    startTransition(async () => {
      const result = await postToNetwork(postId, network, text);
      if (result.ok) {
        toast.success(`Posted to ${label}`, {
          action: { label: "View", onClick: () => window.open(result.url, "_blank", "noopener") },
        });
      } else {
        toast.error(result.error, result.reconnect ? { action: { label: "Reconnect", onClick: () => router.push("/connections") } } : undefined);
      }
    });
  }

  function openComposer() {
    // Open the window during the click so popup blockers allow it.
    window.open(composerUrl({ text, linkUrl }), "_blank", "noopener");
    startTransition(() => recordComposerShare(postId, network));
  }

  return (
    <div className="flex flex-col gap-3">
      <Textarea
        aria-label={`${label} text`}
        className="min-h-28 resize-y"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        {xCount !== null && (
          <span className={cn("text-xs tabular-nums text-muted-foreground", tooLong && "font-bold text-destructive")}>
            {xCount} / 280
          </span>
        )}
        {alreadyShared && (
          <Badge variant="secondary">
            <Check />
            You shared this
          </Badge>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button variant={canPostDirectly ? "outline" : "default"} disabled={!text.trim()} onClick={openComposer}>
            <ExternalLink />
            Open in {label}
          </Button>
          {canPostDirectly && (
            <Button variant="go" disabled={pending || !text.trim() || tooLong} onClick={post}>
              {pending ? <Loader2 className="animate-spin" /> : <Send />}
              Post to {label}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
