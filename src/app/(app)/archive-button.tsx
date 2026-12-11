"use client";

import { useTransition } from "react";
import { archivePost } from "./actions";

export function ArchiveButton({ postId }: { postId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      className="text-sm text-muted-foreground underline"
      disabled={pending}
      onClick={() => startTransition(() => archivePost(postId))}
    >
      Archive
    </button>
  );
}
