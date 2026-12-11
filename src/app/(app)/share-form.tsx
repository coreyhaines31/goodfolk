"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { networks, type Network } from "@/lib/networks";
import { postToNetwork, recordComposerShare, type ShareResult } from "./actions";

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
  const [text, setText] = useState(props.initialText);
  const [result, setResult] = useState<ShareResult | null>(null);
  const [pending, startTransition] = useTransition();

  // X counts every link as 23 characters, plus the space before it.
  const xCount = network === "twitter" ? [...text].length + (linkUrl ? 24 : 0) : null;

  return (
    <div className={cn("space-y-2 border-l-4 pl-3", network === "linkedin" ? "border-[#0a66c2]" : "border-black")}>
      <Label htmlFor={`${postId}-${network}`} className="font-semibold">
        {label}
      </Label>
      <Textarea id={`${postId}-${network}`} rows={network === "linkedin" ? 5 : 3} value={text} onChange={(e) => setText(e.target.value)} />
      {xCount !== null && (
        <p className={cn("text-xs text-muted-foreground", xCount > 280 && "font-semibold text-red-600")}>{xCount} / 280</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canPostDirectly && (
          <Button
            disabled={pending || !text.trim()}
            onClick={() => startTransition(async () => setResult(await postToNetwork(postId, network, text)))}
          >
            {pending ? "Posting…" : `Post to ${label}`}
          </Button>
        )}
        <Button
          variant={canPostDirectly ? "outline" : "default"}
          disabled={!text.trim()}
          onClick={() => {
            // Open the window during the click so popup blockers allow it.
            window.open(composerUrl({ text, linkUrl }), "_blank", "noopener");
            startTransition(() => recordComposerShare(postId, network));
          }}
        >
          Open in {label}
        </Button>
        {alreadyShared && <span className="text-sm text-emerald-700">✓ You shared this</span>}
      </div>
      {result?.ok && (
        <p className="text-sm text-emerald-700">
          Posted.{" "}
          <a href={result.url} target="_blank" rel="noopener" className="underline">
            View on {label}
          </a>
        </p>
      )}
      {result && !result.ok && (
        <p className="text-sm text-red-600">
          {result.error}{" "}
          {result.reconnect && (
            <Link href="/connections" className="underline">
              Go to Connections
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
