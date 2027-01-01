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

  // One post of a draft at a time. Under a lock on the draft row (scheduleShare takes it too), take
  // anything of it still waiting out of the cron's reach, so it can't go out again, and claim the
  // draft with a "posting" row, the same mark the cron uses. The lock is released before the network
  // call; the claim keeps a second "Post now" or a new schedule out until we're done.
  const claimed = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Draft" WHERE id = ${draft.id} FOR UPDATE`;
    const pending = await tx.scheduledShare.findMany({ where: { organizationId, userId: user.id, draftId: draft.id, status: { in: ["scheduled", "failed"] } } });
    const held: typeof pending = [];
    for (const row of pending) {
      // The cron claims rows without the lock, so take each one only while it's still waiting.
      const { count } = await tx.scheduledShare.deleteMany({ where: { id: row.id, status: row.status } });
      if (count > 0) held.push(row);
    }
    // Nothing of it is claimable now, so if nothing is posting it at this point, nothing will start.
    if ((await tx.scheduledShare.count({ where: { draftId: draft.id, status: "posting" } })) > 0) return null;
    const claim = await tx.scheduledShare.create({
      data: { organizationId, userId: user.id, draftId: draft.id, network, text, scheduledFor: new Date(), status: "posting" },
    });
    return { claim, held };
  });
  if (!claimed) return { ok: false, error: "This draft is going out right now. Check your profile in a moment before posting it again." };
  const { claim, held } = claimed;

  // Nothing went out: drop the claim and put back what was waiting.
  const release = async () => {
    try {
      await db.$transaction([db.scheduledShare.delete({ where: { id: claim.id } }), db.scheduledShare.createMany({ data: held })]);
    } catch (err) {
      console.error("Couldn't restore scheduled posts for draft", draft.id, err);
    }
    revalidatePath("/plan");
  };

  let result;
  try {
    result = await publishShare({ organizationId, userId: user.id, post: null, draftId: draft.id, network: network as Network, text });
  } catch (err) {
    await release();
    throw err;
  }
  if (!result.ok) {
    await release();
    return result;
  }
  // It went out. Failing to drop the claim must not turn the post into an error; the cron fails a
  // stuck "posting" row after 15 minutes.
  try {
    await db.scheduledShare.delete({ where: { id: claim.id } });
  } catch (err) {
    console.error("Couldn't clear the posting claim for draft", draft.id, err);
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
// Refuses while the cron is posting it, so that post is recorded against the draft.
export async function deleteDraft(id: string): Promise<{ error: string } | void> {
  const { draft } = await ownDraft(id);
  const posting = await db.scheduledShare.count({ where: { draftId: draft.id, status: "posting" } });
  if (posting > 0) return { error: "This draft is going out right now. Try again in a moment." };
  await db.scheduledShare.deleteMany({ where: { draftId: draft.id, status: { in: ["scheduled", "failed"] } } });
  await db.draft.delete({ where: { id: draft.id } });
  revalidatePath("/drafts");
  revalidatePath("/plan");
  redirect("/drafts");
}
