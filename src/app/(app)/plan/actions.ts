"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { networks } from "@/lib/networks";
import { publishShare } from "@/lib/publish";

const scheduleSchema = z.object({
  id: z.string().optional(),
  postId: z.string(),
  network: z.enum(["linkedin", "twitter"]),
  text: z.string().trim().min(1, "Write something to post."),
  scheduledFor: z.coerce.date(),
});

export type ScheduleResult = { ok: true } | { ok: false; error: string };

// Schedules a post, or reschedules one of the caller's own that hasn't gone out. The time comes
// from the browser as an ISO instant, so it's already in the teammate's time zone.
export async function scheduleShare(input: z.input<typeof scheduleSchema>): Promise<ScheduleResult> {
  const { user, organizationId } = await getMember();
  const parsed = scheduleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { id, postId, network, text, scheduledFor } = parsed.data;
  const { label } = networks[network];

  const ms = scheduledFor.getTime() - Date.now();
  if (ms < 60_000) return { ok: false, error: "Pick a time at least a minute from now." };
  if (ms > 60 * 86_400_000) return { ok: false, error: "Schedule up to 60 days ahead." };

  const post = await db.post.findFirst({ where: { id: postId, organizationId, archivedAt: null }, select: { linkUrl: true } });
  if (!post) return { ok: false, error: "That post is no longer available." };
  if (network === "twitter" && [...text].length + (post.linkUrl ? 24 : 0) > 280) {
    return { ok: false, error: "X allows 280 characters, including the link." };
  }
  const account = await db.account.findFirst({ where: { userId: user.id, providerId: network }, select: { id: true } });
  if (!account) return { ok: false, error: `Connect ${label} on Connections to schedule posts there.` };

  if (id) {
    const { count } = await db.scheduledShare.updateMany({
      where: { id, organizationId, userId: user.id, status: { in: ["scheduled", "failed"] } },
      data: { postId, network, text, scheduledFor, status: "scheduled", error: null },
    });
    if (count === 0) return { ok: false, error: "That post already went out." };
  } else {
    await db.scheduledShare.create({ data: { organizationId, userId: user.id, postId, network, text, scheduledFor, status: "scheduled" } });
  }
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
  const { count } = await db.scheduledShare.updateMany({
    where: { id, organizationId, userId: user.id, status: "failed" },
    data: { status: "posting" },
  });
  if (count === 0) return { ok: false, error: "That post isn't waiting to be retried." };
  const item = await db.scheduledShare.findUniqueOrThrow({ where: { id }, include: { post: true } });
  if (item.post.archivedAt) {
    await db.scheduledShare.update({ where: { id }, data: { status: "failed", error: "An admin archived this post." } });
    return { ok: false, error: "An admin archived this post." };
  }
  const result = await publishShare({ organizationId, userId: user.id, post: item.post, network: item.network as "linkedin" | "twitter", text: item.text });
  await db.scheduledShare.update({
    where: { id },
    data: result.ok ? { status: "posted", error: null, shareId: result.shareId } : { status: "failed", error: result.error },
  });
  revalidatePath("/plan");
  revalidatePath("/");
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}
