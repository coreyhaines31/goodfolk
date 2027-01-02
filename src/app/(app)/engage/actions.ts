"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getMember, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { watchedAccounts } from "@/lib/discover/niche";
import { COMMENT_MAX } from "@/lib/engage/comment";
import { canRead, fetchTargetPosts, targetKey } from "@/lib/engage/sources";
import type { Network } from "@/lib/networks";

// Engage only saves text and marks for the person. Nothing here comments, reacts or posts: the
// person copies their comment and posts it on the network themselves.

// Saving and marking touch only the caller's own items in the active workspace.
const own = async (id: string) => {
  const { user, organizationId } = await getMember();
  return { id, organizationId, userId: user.id };
};

export async function saveComment(id: string, comment: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = z.string().trim().min(1, "Write a comment first.").max(COMMENT_MAX, "Keep it under 3,000 characters.").safeParse(comment);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  await db.engageItem.updateMany({ where: await own(id), data: { comment: parsed.data } });
  return { ok: true };
}

export async function setItemStatus(id: string, status: "open" | "done" | "skipped") {
  z.enum(["open", "done", "skipped"]).parse(status);
  await db.engageItem.updateMany({ where: await own(id), data: { status, actedAt: status === "open" ? null : new Date() } });
  revalidatePath("/engage");
}

export type TargetsResult = { ok: boolean; message: string } | null;

const MAX_TARGETS = 50;

const targetsSchema = z.object({
  kind: z.enum(["target", "prospect"]),
  accounts: z.string().transform((s) => [...new Set(s.split(/[\n,\s]+/).map((x) => x.trim()).filter(Boolean))]),
  note: z
    .string()
    .trim()
    .max(120, "Keep the note under 120 characters.")
    .transform((s) => s || null),
});

// Admins add target accounts and prospects, one @handle or linkedin.com link per line. Their
// recent posts are read right away when the network's key is set.
export async function addTargets(_prev: TargetsResult, form: FormData): Promise<TargetsResult> {
  const { user, organizationId } = await requireAdmin();
  const parsed = targetsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { kind, accounts, note } = parsed.data;
  if (accounts.length === 0) return { ok: false, message: "Add at least one @handle or linkedin.com link." };
  const rows: { network: string; handle: string }[] = [];
  for (const raw of accounts) {
    const { x, linkedin } = watchedAccounts([raw]);
    // X handles ignore case, so @Foo and @foo are one target.
    if (x[0]) rows.push({ network: "twitter", handle: x[0].toLowerCase() });
    else if (linkedin[0]) rows.push({ network: "linkedin", handle: linkedin[0] });
    else return { ok: false, message: `"${raw.slice(0, 60)}" isn't an @handle or a linkedin.com/in or /company link.` };
  }
  const unique = [...new Map(rows.map((r) => [`${r.network}:${r.handle}`, r])).values()];
  // Only accounts not already on the list count toward the cap.
  const existing = await db.engageTarget.findMany({ where: { organizationId }, select: { network: true, handle: true } });
  const have = new Set(existing.map((t) => `${t.network}:${t.handle}`));
  const fresh = unique.filter((r) => !have.has(`${r.network}:${r.handle}`));
  if (existing.length + fresh.length > MAX_TARGETS) {
    return { ok: false, message: `Keep it to ${MAX_TARGETS} accounts or fewer. You have ${existing.length}, and this adds ${fresh.length}.` };
  }
  const { count } = await db.engageTarget.createMany({
    data: fresh.map((r) => ({ ...r, organizationId, kind, note, createdById: user.id })),
    skipDuplicates: true,
  });
  // The accounts are saved either way; if the read fails, the next visit or daily job retries it.
  const fetched = await fetchTargetPosts(organizationId).then(
    (r) => r.fetched,
    (err) => (console.error("Engage targets", err), 0),
  );
  revalidatePath("/engage/targets");
  revalidatePath("/engage");
  const skipped = unique.length - count;
  const added = `Added ${count} ${count === 1 ? "account" : "accounts"}${skipped ? ` (${skipped} already on the list)` : ""}.`;
  const unreadable = rows.filter((r) => !canRead(r.network));
  const missing = [...new Set(unreadable.map((r) => targetKey[r.network as Network]))];
  const found = unreadable.length < rows.length ? ` Found ${fetched} recent ${fetched === 1 ? "post" : "posts"}.` : "";
  const waiting = missing.length ? ` Posts from ${unreadable.length === rows.length ? "them" : "some of them"} show up once ${missing.join(" and ")} is set.` : "";
  return { ok: true, message: `${added}${found}${waiting}` };
}

export async function removeTarget(id: string) {
  const { organizationId } = await requireAdmin();
  await db.engageTarget.deleteMany({ where: { id, organizationId } });
  revalidatePath("/engage/targets");
}

export async function refreshTargets() {
  const { organizationId } = await requireAdmin();
  const result = await fetchTargetPosts(organizationId, { force: true });
  revalidatePath("/engage/targets");
  return result;
}
