"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getMember, requireAdmin } from "@/lib/auth";
import { LOCKED_TX, lockRecipient, lockSwitch } from "@/lib/boost/nudges";
import { db } from "@/lib/db";

// A teammate marks their own nudge done (they reacted or commented themselves) or dismissed, or
// puts it back. Nudges are private: only the person nudged, in this workspace, can change theirs.
export async function setNudgeStatus(id: string, status: "new" | "done" | "dismissed") {
  const { user, organizationId } = await getMember();
  z.object({ id: z.string().min(1).max(64), status: z.enum(["new", "done", "dismissed"]) }).parse({ id, status });
  // Under the recipient's lock, so the boost job doesn't email a nudge dismissed during its last check.
  await db.$transaction(async (tx) => {
    await lockRecipient(tx, user.id);
    await tx.boostNudge.updateMany({ where: { id, organizationId, userId: user.id }, data: { status } });
  }, LOCKED_TX);
  revalidatePath("/boost");
}

export type PreferenceResult = { ok: boolean; message: string } | null;

// Each person's own choices for this workspace. Turning nudges off turns emails off with them.
export async function saveBoostPreferences(_prev: PreferenceResult, form: FormData): Promise<PreferenceResult> {
  const { user, organizationId } = await getMember();
  const nudges = form.get("nudges") === "on";
  const emails = nudges && form.get("emails") === "on";
  // Under the recipient's lock: an email the boost job is about to send sees this, or goes out first.
  await db.$transaction(async (tx) => {
    await lockRecipient(tx, user.id);
    await tx.boostPreference.upsert({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      create: { organizationId, userId: user.id, nudges, emails },
      update: { nudges, emails },
    });
  }, LOCKED_TX);
  revalidatePath("/boost");
  return {
    ok: true,
    message: !nudges ? "Saved. You won't get boost nudges." : emails ? "Saved. You'll get nudges here and by email." : "Saved. Nudges show here, with no emails.",
  };
}

// Admins turn teammate boost on or off for the whole workspace.
export async function setBoostEnabled(enabled: boolean) {
  const { organizationId } = await requireAdmin();
  z.boolean().parse(enabled);
  // Waits for boost emails already going out in this workspace; none starts after it turns boost off.
  await db.$transaction(async (tx) => {
    await lockSwitch(tx, organizationId, false);
    await tx.boostSettings.upsert({ where: { organizationId }, create: { organizationId, enabled }, update: { enabled } });
  }, LOCKED_TX);
  revalidatePath("/settings");
  revalidatePath("/boost");
}
