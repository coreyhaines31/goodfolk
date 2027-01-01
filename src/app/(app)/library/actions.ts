"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getMember, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { askedTopic } from "@/lib/ideas/builtin";
import { chatModeLabel, ideaContext, ideaGenerator, type GeneratorId } from "@/lib/ideas/generator";
import { canEdit, canRemove, isCompanyKind, loadVisibleItems, visibleTo } from "@/lib/library/items";
import { kindLabels, type LibraryKind } from "@/lib/library/search";
import type { Network } from "@/lib/networks";

// The library belongs to the session's workspace. Reads go through visibleTo, so a private item
// is only ever found by its owner; company items are written by admins only.

export type LibraryResult = { ok: boolean; message: string } | null;

const tags = z
  .string()
  .optional()
  .transform((s) => [...new Set((s ?? "").split(",").map((t) => t.trim()).filter(Boolean))])
  .pipe(z.array(z.string().max(40, "Keep each tag under 40 characters.")).max(10, "Use 10 tags or fewer."));
const title = z.string().trim().min(1, "Give it a title.").max(160, "Keep the title under 160 characters.");
const url = z
  .string()
  .trim()
  .optional()
  .transform((s) => s || null)
  .pipe(z.url({ protocol: /^https?$/, error: "Use a full link starting with https://." }).nullable());

const companySchema = z.object({
  kind: z.enum(["talking_point", "launch_note"]),
  title,
  body: z.string().trim().min(1, "Write the details.").max(5000, "Keep it under 5,000 characters."),
  url,
  tags,
  visibility: z.enum(["team", "admins"]),
});
const savedSchema = z.object({ title, tags, visibility: z.enum(["team", "private"]) });

function revalidate(id?: string) {
  revalidatePath("/library");
  if (id) revalidatePath(`/library/${id}`);
}

// Adds a talking point or launch note. Admins only.
export async function createCompanyItem(_prev: LibraryResult, form: FormData): Promise<LibraryResult> {
  const { user, organizationId } = await requireAdmin();
  const parsed = companySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  await db.libraryItem.create({ data: { ...parsed.data, organizationId, createdById: user.id } });
  revalidate();
  return { ok: true, message: `${kindLabels[parsed.data.kind]} added.` };
}

// Edits an item the caller may edit: company items for admins, saved posts for their owner.
export async function updateItem(id: string, _prev: LibraryResult, form: FormData): Promise<LibraryResult> {
  const member = await getMember();
  const item = await db.libraryItem.findFirst({ where: { id, ...visibleTo(member) } });
  if (!item || !canEdit(item, member)) return { ok: false, message: "You can't edit this item." };
  if (isCompanyKind(item.kind)) {
    await requireAdmin();
    const parsed = companySchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
    await db.libraryItem.update({ where: { id: item.id }, data: parsed.data });
  } else {
    const parsed = savedSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
    await db.libraryItem.update({ where: { id: item.id }, data: parsed.data });
  }
  revalidate(item.id);
  return { ok: true, message: "Saved." };
}

export async function removeItem(id: string) {
  const member = await getMember();
  const item = await db.libraryItem.findFirst({ where: { id, ...visibleTo(member) } });
  if (!item || !canRemove(item, member)) throw new Error("You can't remove this item.");
  await db.libraryItem.delete({ where: { id: item.id } });
  revalidate();
  redirect("/library");
}

const visibility = z.enum(["team", "private"]);

// Saving the same post again moves the person's copy to the library they chose.
async function savePost(
  member: Awaited<ReturnType<typeof getMember>>,
  source: { discoverPostId?: string; shareId?: string },
  data: { title: string; body: string; url: string | null; authorName: string | null; network: string },
  to: "team" | "private",
): Promise<LibraryResult> {
  const { organizationId, user } = member;
  if (to === "team") {
    const shared = await db.libraryItem.findFirst({ where: { organizationId, kind: "saved_post", visibility: "team", ...source, NOT: { createdById: user.id } } });
    if (shared) return { ok: true, message: "It's already in the team library." };
  }
  const mine = await db.libraryItem.findFirst({ where: { organizationId, kind: "saved_post", createdById: user.id, ...source } });
  if (mine) await db.libraryItem.update({ where: { id: mine.id }, data: { visibility: to } });
  else await db.libraryItem.create({ data: { ...data, ...source, organizationId, createdById: user.id, kind: "saved_post", visibility: to } });
  revalidate(mine?.id);
  return { ok: true, message: to === "team" ? "Saved to the team library." : "Saved to your private library." };
}

// A Discover post in this workspace, copied in so later refreshes don't change it.
export async function saveDiscoverPost(discoverPostId: string, to: "team" | "private"): Promise<LibraryResult> {
  const member = await getMember();
  visibility.parse(to);
  const post = await db.discoverPost.findFirst({ where: { id: discoverPostId, organizationId: member.organizationId } });
  if (!post) return { ok: false, message: "That post is no longer in Discover." };
  const example = post.source === "sample";
  return savePost(
    member,
    { discoverPostId: post.id },
    {
      title: `${example ? "Example post" : "Post"} by ${post.authorName}`,
      body: post.text,
      url: example ? null : post.url,
      authorName: post.authorName,
      network: post.network,
    },
    to,
  );
}

// One of the caller's own shares in this workspace.
export async function saveOwnShare(shareId: string, to: "team" | "private"): Promise<LibraryResult> {
  const member = await getMember();
  visibility.parse(to);
  const share = await db.share.findFirst({
    where: { id: shareId, organizationId: member.organizationId, userId: member.user.id },
    include: { post: { select: { title: true, linkedinText: true, xText: true } }, draft: { select: { title: true, text: true } } },
  });
  if (!share) return { ok: false, message: "That post is no longer available." };
  const body = share.text ?? (share.network === "twitter" ? share.post?.xText : share.post?.linkedinText) ?? share.draft?.text ?? "";
  if (!body.trim()) return { ok: false, message: "That post has no text to save." };
  return savePost(
    member,
    { shareId: share.id },
    { title: share.post?.title ?? share.draft?.title ?? "My post", body, url: share.externalUrl, authorName: member.user.name, network: share.network },
    to,
  );
}

export type ChatCitation = { id: string; title: string; kind: LibraryKind; url: string | null };
export type ChatAnswer = {
  mode: GeneratorId;
  modeLabel: string;
  note: string | null;
  answer: string;
  draft: { network: Network; text: string } | null;
  cited: ChatCitation[];
};

const question = z.string().trim().min(2, "Ask a question.").max(500, "Keep the question under 500 characters.");

// Answers from the items the asker can see, with AI when it's set up and search plus templates
// otherwise. Nothing is saved or posted.
export async function askLibrary(input: string): Promise<ChatAnswer | { error: string }> {
  const member = await getMember();
  const parsed = question.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const [items, ctx] = await Promise.all([loadVisibleItems(member), ideaContext(member.organizationId, member.user.id, member.user.name)]);
  const generator = ideaGenerator();
  const out = await generator.libraryChat(ctx, parsed.data, items);
  const byId = new Map(items.map((i) => [i.id, i]));
  return {
    mode: out.generator,
    modeLabel: chatModeLabel(out.generator),
    note: generator.id === "ai" && out.generator === "builtin" ? "The AI didn't answer this time, so this came from search and templates." : null,
    answer: out.answer,
    draft: out.draft,
    cited: out.cited.flatMap((id) => {
      const i = byId.get(id);
      return i ? [{ id: i.id, title: i.title, kind: i.kind as LibraryKind, url: i.url }] : [];
    }),
  };
}

const chatDraftSchema = z.object({
  question,
  network: z.enum(["linkedin", "twitter"]),
  text: z.string().trim().min(1).max(3000),
  cited: z.array(z.string()).max(12),
});

// Turns a chat answer into the person's own private draft and opens it. Nothing is posted.
export async function draftFromChat(input: z.input<typeof chatDraftSchema>) {
  const member = await getMember();
  const { question, network, text, cited } = chatDraftSchema.parse(input);
  // Only items the person can still see are named beside the draft.
  const found = await db.libraryItem.findMany({ where: { id: { in: cited }, ...visibleTo(member) }, select: { id: true, title: true, kind: true, url: true } });
  const used = cited.flatMap((id) => found.filter((f) => f.id === id));
  const topic = askedTopic(question);
  const draft = await db.draft.create({
    data: {
      organizationId: member.organizationId,
      userId: member.user.id,
      network,
      title: `From the library: ${topic.length > 60 ? `${topic.slice(0, 59)}…` : topic}`,
      text,
      inspiration: [`You asked the library: "${question}"`, used.length ? `It used:\n${used.map((u) => `• ${u.title} (${kindLabels[u.kind as LibraryKind].toLowerCase()})`).join("\n")}` : null]
        .filter(Boolean)
        .join("\n\n"),
      sourceUrl: used.find((u) => u.url)?.url ?? null,
    },
  });
  revalidatePath("/drafts");
  redirect(`/drafts/${draft.id}`);
}
