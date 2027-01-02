"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { auth, getMember, requireAdmin } from "@/lib/auth";
import { lockRecipient, withBoostLock } from "@/lib/boost/nudges";
import { db } from "@/lib/db";
import type { Network } from "@/lib/networks";
import { publishShare } from "@/lib/publish";

const network = z.enum(["linkedin", "twitter"]);

// A post in the caller's workspace. Posts from other workspaces look the same as missing ones.
async function activePost(organizationId: string, postId: string) {
  const post = await db.post.findFirst({ where: { id: postId, organizationId, archivedAt: null } });
  if (!post) throw new Error("That post is no longer available.");
  return post;
}

export type ShareResult = { ok: true; url: string } | { ok: false; error: string; reconnect?: boolean };

// Posts directly from the teammate's connected account.
export async function postToNetwork(postId: string, net: Network, text: string): Promise<ShareResult> {
  const { user, organizationId } = await getMember();
  network.parse(net);
  const post = await activePost(organizationId, postId);
  const result = await publishShare({ organizationId, userId: user.id, post, network: net, text });
  if (result.ok) revalidatePath("/");
  return result.ok ? { ok: true, url: result.url } : result;
}

// The teammate opened the network's own post box. We count the click as a share.
export async function recordComposerShare(postId: string, net: Network) {
  const { user, organizationId } = await getMember();
  network.parse(net);
  await activePost(organizationId, postId);
  await db.share.create({ data: { organizationId, postId, userId: user.id, network: net, method: "composer" } });
  revalidatePath("/");
}

const linkedinUrl = z
  .string()
  .trim()
  .transform((s) => s.replace(/[?#].*$/, "").replace(/\/$/, ""))
  .pipe(z.union([z.literal(""), z.string().regex(/^https:\/\/(www\.)?linkedin\.com\/in\/[^/]+$/, "Paste your profile link, like https://www.linkedin.com/in/your-name")]));

// The public profile analytics reads LinkedIn numbers from. It belongs to the person, not the workspace.
export async function saveLinkedinUrl(_prev: string | null, form: FormData) {
  const { user } = await getMember();
  const parsed = linkedinUrl.safeParse(form.get("linkedinUrl") ?? "");
  if (!parsed.success) return parsed.error.issues[0].message;
  await db.user.update({ where: { id: user.id }, data: { linkedinUrl: parsed.data || null } });
  revalidatePath("/connections");
  return null;
}

export async function disconnect(net: Network) {
  const { user } = await getMember();
  network.parse(net);
  await db.account.deleteMany({ where: { userId: user.id, providerId: net } });
  revalidatePath("/connections");
}

const optional = z
  .string()
  .trim()
  .transform((s) => s || null);

const postSchema = z
  .object({
    title: z.string().trim().min(1, "Add a title."),
    linkUrl: optional.pipe(z.url({ protocol: /^https?$/, error: "Use a full link starting with https://" }).nullable()),
    linkedinText: optional,
    xText: optional,
    notes: optional,
  })
  .refine((p) => p.linkedinText || p.xText, { error: "Add suggested text for LinkedIn, X, or both." });

export async function createPost(_prev: string | null, form: FormData) {
  const { user, organizationId } = await requireAdmin();
  const parsed = postSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return parsed.error.issues[0].message;
  await db.post.create({ data: { ...parsed.data, organizationId, createdById: user.id } });
  revalidatePath("/");
  redirect("/");
}

export async function archivePost(postId: string) {
  const { organizationId } = await requireAdmin();
  await db.post.updateMany({ where: { id: postId, organizationId }, data: { archivedAt: new Date() } });
  revalidatePath("/");
}

const inviteSchema = z.object({
  name: z.string().trim().min(1, "Add a name."),
  email: z.email("Use a valid email.").transform((e) => e.toLowerCase()),
  role: z.enum(["member", "admin"]),
});

export type InviteResult = { ok: boolean; message: string };

// Adds the teammate to this workspace, creating their goodfolk account if they're new, and emails
// them a sign-in link.
export async function invite(_prev: InviteResult | null, form: FormData): Promise<InviteResult> {
  const { organizationId } = await requireAdmin();
  const parsed = inviteSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { name, email, role } = parsed.data;
  const user =
    (await db.user.findUnique({ where: { email } })) ??
    (await db.user.create({ data: { id: crypto.randomUUID(), name, email } }));
  const existing = await db.member.findUnique({ where: { organizationId_userId: { organizationId, userId: user.id } } });
  if (existing) return { ok: false, message: `${email} is already on the team.` };
  await db.member.create({ data: { id: crypto.randomUUID(), organizationId, userId: user.id, role, createdAt: new Date() } });
  await sendSignInLink(email);
  revalidatePath("/team");
  return { ok: true, message: `Invited ${name}. They'll get a sign-in link by email.` };
}

export async function resendSignInLink(userId: string) {
  const { organizationId } = await requireAdmin();
  const member = await db.member.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
    include: { user: { select: { email: true } } },
  });
  if (member) await sendSignInLink(member.user.email);
}

// Removes a teammate from this workspace. Their shares stay on the record. Admins can't remove
// owners, and nobody removes themselves here.
export async function removeMember(userId: string): Promise<{ ok: boolean; message: string }> {
  const me = await requireAdmin();
  if (userId === me.user.id) return { ok: false, message: "You can't remove yourself." };
  const member = await db.member.findUnique({ where: { organizationId_userId: { organizationId: me.organizationId, userId } } });
  if (!member) return { ok: false, message: "That person isn't on this team." };
  if (member.role === "owner" && me.role !== "owner") return { ok: false, message: "Only an owner can remove an owner." };
  // Under their teammate-boost lock, so a boost email about to go out to them sees the removal.
  await withBoostLock(
    (tx) => lockRecipient(tx, userId),
    (tx) => tx.member.delete({ where: { id: member.id } }),
  );
  revalidatePath("/team");
  return { ok: true, message: "Removed from the team." };
}

async function sendSignInLink(email: string) {
  await auth.api.signInMagicLink({ body: { email, callbackURL: "/connections" }, headers: await headers() });
}
