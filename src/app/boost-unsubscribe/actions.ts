"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readUnsubscribeToken } from "@/lib/boost/token";

// Turns boost emails off for the person and workspace the signed link was sent for. No sign-in:
// the signature is the proof. It runs on a button press, never on page load, so link scanners that
// open emails don't unsubscribe anyone.
export async function unsubscribeFromBoost(form: FormData) {
  const token = String(form.get("t") ?? "");
  const secret = process.env.BETTER_AUTH_SECRET;
  const nudgeId = secret ? readUnsubscribeToken(token, secret) : null;
  const nudge = nudgeId ? await db.boostNudge.findUnique({ where: { id: nudgeId }, select: { organizationId: true, userId: true } }) : null;
  if (!nudge) redirect("/boost-unsubscribe");
  await db.boostPreference.upsert({
    where: { organizationId_userId: nudge },
    create: { ...nudge, emails: false },
    update: { emails: false },
  });
  redirect(`/boost-unsubscribe?t=${encodeURIComponent(token)}&done=1`);
}
