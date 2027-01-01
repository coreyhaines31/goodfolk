"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import type { Network } from "@/lib/networks";
import { draftPosting, lockDraft, publishShare } from "@/lib/publish";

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

  // One post of a draft at a time: under the draft lock, refuse if it's already going out, else
  // claim it with a "posting" row, the same mark the cron uses. Its waiting rows stay as they are;
  // the cron and retries skip them while the claim exists. The lock is released before posting.
  const claim = await db.$transaction(async (tx) => {
    if (!(await lockDraft(tx, draft.id))) return "gone";
    if (await draftPosting(tx, draft.id)) return "posting";
    await tx.draft.update({ where: { id: draft.id }, data: { network, text } });
    return tx.scheduledShare.create({ data: { organizationId, userId: user.id, draftId: draft.id, network, text, scheduledFor: new Date(), status: "posting" } });
  });
  if (claim === "gone") return { ok: false, error: "That draft is no longer available." };
  if (claim === "posting") return { ok: false, error: "This draft is going out right now. Check your profile in a moment before posting it again." };

  // Nothing went out: drop the claim, and anything scheduled goes out as planned. If this fails,
  // the cron's sweep fails the claim and holds the draft's schedules for the teammate to check.
  const dropClaim = () => db.scheduledShare.delete({ where: { id: claim.id } }).catch((err) => console.error("Couldn't clear the posting claim for draft", draft.id, err));
  // It may have gone out: leave the claim as the draft's one failed row (it holds the text and
  // network tried) for the teammate to check, and drop the draft's other waiting rows, so nothing
  // posts it again on its own and a retry can post it at most once. Same rule as the cron's sweep,
  // which also does this later if it fails here.
  const holdUnknown = () =>
    db
      .$transaction(async (tx) => {
        await lockDraft(tx, draft.id);
        const { count } = await tx.scheduledShare.updateMany({
          where: { id: claim.id, status: "posting" },
          data: { status: "failed", error: "goodfolk lost track of this post. Check your profile before posting it again." },
        });
        if (count > 0) {
          await tx.scheduledShare.deleteMany({ where: { draftId: draft.id, id: { not: claim.id }, status: { in: ["scheduled", "failed"] } } });
        }
      })
      .catch((err) => console.error("Couldn't hold scheduled posts for draft", draft.id, err));
  let result;
  try {
    result = await publishShare({ organizationId, userId: user.id, post: null, draftId: draft.id, network: network as Network, text });
  } catch (err) {
    await holdUnknown();
    revalidatePath("/plan");
    throw err;
  }
  if (!result.ok) {
    await (result.unknownOutcome ? holdUnknown() : dropClaim());
    revalidatePath(`/drafts/${id}`);
    revalidatePath("/plan");
    return result;
  }

  // It went out: keep the claim as the posted record (Your week shows it, and it's never retried)
  // and remove the draft's waiting rows so nothing goes out twice. Failing here must not turn the
  // post into an error; if both tries fail, the sweep finds the recorded share and marks it posted.
  const { shareId } = result;
  const finish = () =>
    db.$transaction(async (tx) => {
      await lockDraft(tx, draft.id);
      await tx.scheduledShare.update({ where: { id: claim.id }, data: { status: "posted", shareId, error: null } });
      await tx.scheduledShare.deleteMany({ where: { organizationId, userId: user.id, draftId: draft.id, status: { in: ["scheduled", "failed"] } } });
    });
  try {
    await finish().catch((err) => {
      console.error("Couldn't mark draft post as posted, retrying", draft.id, err);
      return finish();
    });
  } catch (err) {
    console.error("Couldn't mark draft post as posted", draft.id, claim.id, err);
  }
  revalidatePath(`/drafts/${id}`);
  revalidatePath("/drafts");
  revalidatePath("/plan");
  return { ok: true, url: result.url };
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
// Refuses while it's going out, so that post is recorded against the draft.
export async function deleteDraft(id: string): Promise<{ error: string } | void> {
  const { draft } = await ownDraft(id);
  const error = await db.$transaction(async (tx) => {
    if (!(await lockDraft(tx, draft.id))) return null;
    if (await draftPosting(tx, draft.id)) return "This draft is going out right now. Try again in a moment.";
    await tx.scheduledShare.deleteMany({ where: { draftId: draft.id, status: { in: ["scheduled", "failed"] } } });
    await tx.draft.delete({ where: { id: draft.id } });
    return null;
  });
  if (error) return { error };
  revalidatePath("/drafts");
  revalidatePath("/plan");
  redirect("/drafts");
}
