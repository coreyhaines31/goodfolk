"use server";

import { redirect } from "next/navigation";
import { resolveUnsubscribe } from "@/lib/boost/nudges";
import { db } from "@/lib/db";

// Turns boost emails off for the person and workspace the signed link was sent for. No sign-in:
// the token is the proof. It runs on a button press, never on page load, so link scanners that
// open emails don't unsubscribe anyone. Someone no longer on the team gets no boost emails anyway.
export async function unsubscribeFromBoost(form: FormData) {
  const token = String(form.get("t") ?? "");
  const target = await resolveUnsubscribe(token);
  if (!target) redirect("/boost-unsubscribe");
  const member = await db.member.findUnique({ where: { organizationId_userId: target }, select: { id: true } });
  if (member) {
    await db.boostPreference.upsert({
      where: { organizationId_userId: target },
      create: { ...target, emails: false },
      update: { emails: false },
    });
  }
  redirect(`/boost-unsubscribe?t=${encodeURIComponent(token)}`);
}
