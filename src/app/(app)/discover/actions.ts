"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getMember, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { refreshDiscover } from "@/lib/discover/refresh";
import { formatMultiple } from "@/lib/discover/score";
import { ideaContext, ideaGenerator } from "@/lib/ideas/generator";

// A Discover post in the caller's workspace. Other workspaces' posts look the same as missing ones.
async function discoverPost(organizationId: string, id: string) {
  const post = await db.discoverPost.findFirst({ where: { id, organizationId } });
  if (!post) throw new Error("That post is no longer in Discover.");
  return post;
}

// Saved and dismissed marks belong to the person. Setting the same mark again clears it.
export async function reactToPost(id: string, kind: "saved" | "dismissed") {
  const { user, organizationId } = await getMember();
  z.enum(["saved", "dismissed"]).parse(kind);
  await discoverPost(organizationId, id);
  const existing = await db.discoverReaction.findUnique({ where: { discoverPostId_userId: { discoverPostId: id, userId: user.id } } });
  if (existing?.kind === kind) await db.discoverReaction.delete({ where: { id: existing.id } });
  else {
    await db.discoverReaction.upsert({
      where: { discoverPostId_userId: { discoverPostId: id, userId: user.id } },
      create: { organizationId, discoverPostId: id, userId: user.id, kind },
      update: { kind },
    });
  }
  revalidatePath("/discover");
}

// Starts a private draft in the teammate's own words, with the source post kept as inspiration.
// Nothing is posted: the draft opens in the editor.
export async function riffOnPost(id: string) {
  const { user, organizationId } = await getMember();
  const post = await discoverPost(organizationId, id);
  const ctx = await ideaContext(organizationId, user.id, user.name);
  const { text } = await ideaGenerator().riff(ctx, {
    network: post.network as "linkedin" | "twitter",
    authorName: post.authorName,
    text: post.text,
  });
  const example = post.source === "sample";
  const draft = await db.draft.create({
    data: {
      organizationId,
      userId: user.id,
      network: post.network,
      title: `Riff on ${post.authorName}`,
      text,
      inspiration: `${example ? "Example post" : "Post"} by ${post.authorName}, ${formatMultiple(post.breakout)} their usual ${post.metric}:\n\n${post.text}`,
      sourceUrl: example ? null : post.url,
      discoverPostId: post.id,
    },
  });
  redirect(`/drafts/${draft.id}`);
}

// Admins keep the feed on-brand by hiding one post or everything from one author.
export async function hidePost(id: string) {
  const { organizationId } = await requireAdmin();
  await db.discoverPost.updateMany({ where: { id, organizationId }, data: { hiddenAt: new Date() } });
  revalidatePath("/discover");
}

export async function hideAuthor(id: string) {
  const { organizationId } = await requireAdmin();
  const post = await discoverPost(organizationId, id);
  const settings = await db.workspaceSettings.findUnique({ where: { organizationId }, select: { hiddenAuthors: true } });
  const hiddenAuthors = [...new Set([...(settings?.hiddenAuthors ?? []), post.authorKey])];
  await db.workspaceSettings.upsert({ where: { organizationId }, create: { organizationId, hiddenAuthors }, update: { hiddenAuthors } });
  revalidatePath("/discover");
  revalidatePath("/settings");
}

export async function refreshFeed() {
  const { organizationId } = await requireAdmin();
  const result = await refreshDiscover(organizationId);
  revalidatePath("/discover");
  return result;
}
