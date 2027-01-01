"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { networks } from "@/lib/networks";
import { clearedNote, draftPosting, holdUncertain, lockDraft, publishShare } from "@/lib/publish";

// Either an admin's post or the teammate's own draft.
const scheduleSchema = z
  .object({
    id: z.string().optional(),
    postId: z.string().optional(),
    draftId: z.string().optional(),
    network: z.enum(["linkedin", "twitter"]),
    text: z.string().trim().min(1, "Write something to post."),
    scheduledFor: z.coerce.date(),
  })
  .refine((s) => Boolean(s.postId) !== Boolean(s.draftId), { error: "Pick a post or a draft to schedule." });

export type ScheduleResult = { ok: true } | { ok: false; error: string };

// Schedules a post, or reschedules one of the caller's own that hasn't gone out. The time comes
// from the browser as an ISO instant, so it's already in the teammate's time zone.
export async function scheduleShare(input: z.input<typeof scheduleSchema>): Promise<ScheduleResult> {
  const { user, organizationId } = await getMember();
  const parsed = scheduleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { postId = null, draftId = null, network, text, scheduledFor } = parsed.data;
  let { id } = parsed.data;
  const { label } = networks[network];

  const ms = scheduledFor.getTime() - Date.now();
  if (ms < 60_000) return { ok: false, error: "Pick a time at least a minute from now." };
  if (ms > 60 * 86_400_000) return { ok: false, error: "Schedule up to 60 days ahead." };

  let linkUrl: string | null = null;
  if (postId) {
    const post = await db.post.findFirst({ where: { id: postId, organizationId, archivedAt: null }, select: { linkUrl: true } });
    if (!post) return { ok: false, error: "That post is no longer available." };
    linkUrl = post.linkUrl;
  } else {
    const draft = await db.draft.findFirst({ where: { id: draftId!, organizationId, userId: user.id }, select: { id: true } });
    if (!draft) return { ok: false, error: "That draft is no longer available." };
  }
  if (network === "twitter" && [...text].length + (linkUrl ? 24 : 0) > 280) {
    return { ok: false, error: "X allows 280 characters, including the link." };
  }
  const account = await db.account.findFirst({ where: { userId: user.id, providerId: network }, select: { id: true } });
  if (!account) return { ok: false, error: `Connect ${label} on Connections to schedule posts there.` };

  // For a draft, this takes the same lock on the draft row as "Post now" (postDraft) and refuses
  // while it's going out, so a new schedule can't slip in beside an immediate post.
  const error = await db.$transaction(async (tx) => {
    if (draftId) {
      if (!(await lockDraft(tx, draftId))) return "That draft is no longer available.";
      if (await draftPosting(tx, draftId)) return "This draft is going out right now. Try again in a moment.";
      // A draft has at most one post waiting to go out; scheduling again moves it.
      id ??= (await tx.scheduledShare.findFirst({ where: { draftId, userId: user.id, status: { in: ["scheduled", "failed"] } }, select: { id: true } }))?.id;
    }
    if (id) {
      const { count } = await tx.scheduledShare.updateMany({
        where: { id, organizationId, userId: user.id, status: { in: ["scheduled", "failed"] } },
        data: { postId, draftId, network, text, scheduledFor, status: "scheduled", error: null },
      });
      if (count === 0) return "That post already went out.";
    } else {
      await tx.scheduledShare.create({ data: { organizationId, userId: user.id, postId, draftId, network, text, scheduledFor, status: "scheduled" } });
    }
    // The draft keeps the words that will go out.
    if (draftId) await tx.draft.update({ where: { id: draftId }, data: { network, text } });
    return null;
  });
  if (error) return { ok: false, error };
  if (draftId) revalidatePath("/drafts");
  revalidatePath("/plan");
  return { ok: true };
}

export async function cancelScheduled(id: string) {
  const { user, organizationId } = await getMember();
  await db.scheduledShare.deleteMany({ where: { id, organizationId, userId: user.id, status: { in: ["scheduled", "failed"] } } });
  revalidatePath("/plan");
}

// Posts a failed scheduled share right away, with the text it kept.
export async function postScheduledNow(id: string): Promise<ScheduleResult> {
  const { user, organizationId } = await getMember();
  // A draft's row waits while something else of that draft is going out, under the draft lock.
  const claim = await db.$transaction(async (tx) => {
    const row = await tx.scheduledShare.findFirst({ where: { id, organizationId, userId: user.id, status: "failed" }, select: { draftId: true } });
    if (row?.draftId && (await lockDraft(tx, row.draftId)) && (await draftPosting(tx, row.draftId))) return "busy";
    const { count } = await tx.scheduledShare.updateMany({ where: { id, organizationId, userId: user.id, status: "failed" }, data: { status: "posting" } });
    return count > 0 ? "claimed" : "missing";
  });
  if (claim === "busy") return { ok: false, error: "This draft is going out right now. Check your profile in a moment before posting it again." };
  if (claim === "missing") return { ok: false, error: "That post isn't waiting to be retried." };
  const item = await db.scheduledShare.findUniqueOrThrow({ where: { id }, include: { post: true } });
  const blocked = item.post?.archivedAt ? "An admin archived this post." : !item.post && !item.draftId ? "You deleted the draft this post came from." : null;
  if (blocked) {
    await db.scheduledShare.update({ where: { id }, data: { status: "failed", error: blocked } });
    return { ok: false, error: blocked };
  }
  const result = await publishShare({
    organizationId,
    userId: user.id,
    post: item.post,
    draftId: item.draftId,
    network: item.network as "linkedin" | "twitter",
    text: item.text,
  });
  const { draftId } = item;
  let cleared: number | null = null;
  if (result.ok && draftId) {
    // It went out: under the draft lock, drop the draft's other waiting rows so it can't go out
    // again. Failing here must not report the post as failed; the cron's sweep finds the share.
    try {
      await db.$transaction(async (tx) => {
        await lockDraft(tx, draftId);
        await tx.scheduledShare.update({ where: { id }, data: { status: "posted", error: null, shareId: result.shareId } });
        await tx.scheduledShare.deleteMany({ where: { draftId, id: { not: id }, status: { in: ["scheduled", "failed"] } } });
      });
    } catch (err) {
      console.error("Couldn't mark retried draft post as posted", id, err);
    }
  } else if (!result.ok && result.unknownOutcome) {
    // It may have gone out: this stays the draft's one failed row, and nothing else of it auto-posts.
    try {
      cleared = await holdUncertain(id, item.draftId, result.error);
    } catch (err) {
      // The row stays "posting"; the cron's sweep fails it and clears the draft's other rows.
      console.error("Couldn't hold retried post", id, err);
    }
  } else {
    await db.scheduledShare.update({
      where: { id },
      data: result.ok ? { status: "posted", error: null, shareId: result.shareId } : { status: "failed", error: result.error },
    });
  }
  revalidatePath("/plan");
  revalidatePath("/");
  return result.ok ? { ok: true } : { ok: false, error: result.error + clearedNote(cleared) };
}
