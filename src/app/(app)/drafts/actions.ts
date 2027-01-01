"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import type { Network } from "@/lib/networks";
import { publishShare } from "@/lib/publish";

const draftSchema = z.object({
  network: z.enum(["linkedin", "twitter"]),
  text: z.string().max(3000, "Keep it under 3,000 characters."),
});

// Drafts are private: every action checks the draft belongs to the caller in this workspace.
async function ownDraft(id: string) {
  const { user, organizationId } = await getMember();
  const draft = await db.draft.findFirst({ where: { id, organizationId, userId: user.id } });
  if (!draft) throw new Error("That draft is no longer available.");
  return { user, organizationId, draft };
}

export async function saveDraft(id: string, input: z.input<typeof draftSchema>) {
  const { draft } = await ownDraft(id);
  const data = draftSchema.parse(input);
  await db.draft.update({ where: { id: draft.id }, data });
  revalidatePath("/drafts");
}

export type DraftPostResult = { ok: true; url: string } | { ok: false; error: string; reconnect?: boolean };

// Posts the draft now from the teammate's connected account. Only ever runs on their click.
export async function postDraft(id: string, input: z.input<typeof draftSchema>): Promise<DraftPostResult> {
  const { user, organizationId, draft } = await ownDraft(id);
  const { network, text } = draftSchema.parse(input);
  if (!text.trim()) return { ok: false, error: "Write something to post." };
  await db.draft.update({ where: { id: draft.id }, data: { network, text } });
  const result = await publishShare({ organizationId, userId: user.id, post: null, draftId: draft.id, network: network as Network, text });
  revalidatePath(`/drafts/${id}`);
  revalidatePath("/drafts");
  return result.ok ? { ok: true, url: result.url } : result;
}

// They opened the network's own post box with the draft filled in. Like the feed, we count the click.
export async function recordDraftComposerShare(id: string, input: z.input<typeof draftSchema>) {
  const { user, organizationId, draft } = await ownDraft(id);
  const { network, text } = draftSchema.parse(input);
  await db.draft.update({ where: { id: draft.id }, data: { network, text } });
  await db.share.create({ data: { organizationId, draftId: draft.id, userId: user.id, network, method: "composer", text } });
  revalidatePath(`/drafts/${id}`);
  revalidatePath("/drafts");
}

// Deletes the draft and anything of it still waiting to go out. Posted shares stay on the record.
export async function deleteDraft(id: string) {
  const { draft } = await ownDraft(id);
  await db.scheduledShare.deleteMany({ where: { draftId: draft.id, status: { in: ["scheduled", "failed"] } } });
  await db.draft.delete({ where: { id: draft.id } });
  revalidatePath("/drafts");
  revalidatePath("/plan");
  redirect("/drafts");
}
