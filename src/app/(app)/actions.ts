"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { auth, getUser, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { networks, type Network } from "@/lib/networks";

const network = z.enum(["linkedin", "twitter"]);

async function activePost(postId: string) {
  const post = await db.post.findFirst({ where: { id: postId, archivedAt: null } });
  if (!post) throw new Error("That post is no longer available.");
  return post;
}

export type ShareResult = { ok: true; url: string } | { ok: false; error: string; reconnect?: boolean };

// Posts directly from the teammate's connected account.
export async function postToNetwork(postId: string, net: Network, text: string): Promise<ShareResult> {
  const user = await getUser();
  network.parse(net);
  const post = await activePost(postId);
  const account = await db.account.findFirst({ where: { userId: user.id, providerId: net } });
  const { label } = networks[net];
  if (!account) return { ok: false, error: `Connect ${label} first.`, reconnect: true };

  let accessToken: string;
  try {
    // Refreshes X tokens when they're near expiry. LinkedIn self-serve apps get no refresh
    // token, so an expired LinkedIn token fails here and the teammate reconnects.
    ({ accessToken } = await auth.api.getAccessToken({ body: { accountId: account.id, userId: user.id } }));
  } catch {
    return { ok: false, error: `Your ${label} connection expired. Reconnect it to keep posting.`, reconnect: true };
  }

  try {
    const url = await networks[net].publish(accessToken, account.accountId, {
      text: text.trim(),
      linkUrl: post.linkUrl,
      title: post.title,
    });
    await db.share.create({ data: { postId, userId: user.id, network: net, method: "api", externalUrl: url } });
    revalidatePath("/");
    return { ok: true, url };
  } catch (err) {
    console.error(err);
    return { ok: false, error: `${label} didn't accept the post. ${(err as Error).message.slice(0, 300)}` };
  }
}

// The teammate opened the network's own post box. We count the click as a share.
export async function recordComposerShare(postId: string, net: Network) {
  const user = await getUser();
  network.parse(net);
  await activePost(postId);
  await db.share.create({ data: { postId, userId: user.id, network: net, method: "composer" } });
  revalidatePath("/");
}

export async function disconnect(net: Network) {
  const user = await getUser();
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
  const admin = await requireAdmin();
  const parsed = postSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return parsed.error.issues[0].message;
  await db.post.create({ data: { ...parsed.data, createdById: admin.id } });
  revalidatePath("/");
  redirect("/");
}

export async function archivePost(postId: string) {
  await requireAdmin();
  await db.post.update({ where: { id: postId }, data: { archivedAt: new Date() } });
  revalidatePath("/");
}

const inviteSchema = z.object({
  name: z.string().trim().min(1, "Add a name."),
  email: z.email("Use a valid email.").transform((e) => e.toLowerCase()),
  role: z.enum(["member", "admin"]),
});

export type InviteResult = { ok: boolean; message: string };

// Adds the teammate and emails them a sign-in link.
export async function invite(_prev: InviteResult | null, form: FormData): Promise<InviteResult> {
  await requireAdmin();
  const parsed = inviteSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { name, email, role } = parsed.data;
  if (await db.user.findUnique({ where: { email } })) return { ok: false, message: `${email} is already on the team.` };
  await db.user.create({ data: { id: crypto.randomUUID(), name, email, role } });
  await sendSignInLink(email);
  revalidatePath("/team");
  return { ok: true, message: `Invited ${name}. They'll get a sign-in link by email.` };
}

export async function resendSignInLink(email: string) {
  await requireAdmin();
  await sendSignInLink(email);
}

async function sendSignInLink(email: string) {
  await auth.api.signInMagicLink({ body: { email, callbackURL: "/connections" }, headers: await headers() });
}
