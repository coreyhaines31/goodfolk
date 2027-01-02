"use server";

import { redirect } from "next/navigation";
import { LOCKED_TX, lockRecipient, resolveUnsubscribe } from "@/lib/boost/nudges";
import { db } from "@/lib/db";

// Turns boost emails off for the person and workspace the signed link was sent for. No sign-in:
// the token is the proof. It runs on a button press, never on page load, so link scanners that
// open emails don't unsubscribe anyone. Someone no longer on the team gets no boost emails anyway.
export async function unsubscribeFromBoost(form: FormData) {
  const token = String(form.get("t") ?? "");
  const target = resolveUnsubscribe(token);
  if (!target) redirect("/boost-unsubscribe");
  // Under the recipient's lock: an email the boost job is about to send sees this, or goes out first.
  await db.$transaction(async (tx) => {
    await lockRecipient(tx, target.userId);
    const member = await tx.member.findUnique({ where: { organizationId_userId: target }, select: { id: true } });
    if (!member) return;
    await tx.boostPreference.upsert({
      where: { organizationId_userId: target },
      create: { ...target, emails: false },
      update: { emails: false },
    });
  }, LOCKED_TX);
  redirect(`/boost-unsubscribe?t=${encodeURIComponent(token)}`);
}
