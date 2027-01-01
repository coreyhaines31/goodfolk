"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { ideaContext, ideaGenerator, type GeneratorId } from "@/lib/ideas/generator";

// Pillars, ideas and the profile behind them are private to the person. Every query here filters
// on the session's workspace and the caller's own user ID.

const MAX_PILLARS = 5;
const IDEAS_PER_PILLAR = 4;

const profileSchema = z.object({
  role: z
    .string()
    .trim()
    .max(80, "Keep your role under 80 characters.")
    .transform((s) => s || null),
  interests: z
    .string()
    .trim()
    .max(400, "Keep interests under 400 characters.")
    .transform((s) => s || null),
});

export type ProfileResult = { ok: boolean; message: string } | null;

export async function saveProfile(_prev: ProfileResult, form: FormData): Promise<ProfileResult> {
  const { user, organizationId } = await getMember();
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  await db.employeeProfile.upsert({
    where: { organizationId_userId: { organizationId, userId: user.id } },
    create: { organizationId, userId: user.id, ...parsed.data },
    update: parsed.data,
  });
  revalidatePath("/ideas");
  return { ok: true, message: "Saved." };
}

// Pillar suggestions from role, interests and company messaging. Not saved until the person adds one.
export async function suggestPillars(): Promise<{ generator: GeneratorId; pillars: { name: string; description: string }[] }> {
  const { user, organizationId } = await getMember();
  const existing = await db.contentPillar.findMany({ where: { organizationId, userId: user.id }, select: { name: true } });
  const ctx = await ideaContext(organizationId, user.id, user.name);
  return ideaGenerator().suggestPillars(ctx, existing.map((p) => p.name));
}

const pillarSchema = z.object({
  name: z.string().trim().min(1, "Name the pillar.").max(60, "Keep the name under 60 characters."),
  description: z
    .string()
    .trim()
    .max(200)
    .transform((s) => s || null),
});

async function ownPillar(id: string) {
  const { user, organizationId } = await getMember();
  const pillar = await db.contentPillar.findFirst({ where: { id, organizationId, userId: user.id } });
  if (!pillar) throw new Error("That pillar is no longer available.");
  return { user, organizationId, pillar };
}

// Writes a fresh set of ideas for a pillar. Each round rotates to new angles, and angles the
// person dismissed before are tried last.
async function generateIdeas(organizationId: string, user: { id: string; name: string }, pillar: { id: string; name: string; description: string | null }) {
  const [ctx, previous, dismissed] = await Promise.all([
    ideaContext(organizationId, user.id, user.name),
    db.postIdea.findMany({ where: { pillarId: pillar.id }, select: { hook: true } }),
    db.postIdea.findMany({ where: { organizationId, userId: user.id, status: "dismissed" }, select: { angle: true } }),
  ]);
  const { generator, ideas } = await ideaGenerator().ideas(
    ctx,
    { name: pillar.name, description: pillar.description ?? "" },
    {
      count: IDEAS_PER_PILLAR,
      round: Math.floor(previous.length / IDEAS_PER_PILLAR),
      avoidAngles: [...new Set(dismissed.map((d) => d.angle))],
      avoidHooks: previous.map((p) => p.hook),
    },
  );
  await db.postIdea.createMany({ data: ideas.map((i) => ({ ...i, organizationId, userId: user.id, pillarId: pillar.id, generator })) });
}

export async function addPillar(input: z.input<typeof pillarSchema>): Promise<string | null> {
  const { user, organizationId } = await getMember();
  const parsed = pillarSchema.safeParse(input);
  if (!parsed.success) return parsed.error.issues[0].message;
  const existing = await db.contentPillar.findMany({ where: { organizationId, userId: user.id }, select: { name: true, position: true } });
  if (existing.length >= MAX_PILLARS) return `Keep it to ${MAX_PILLARS} pillars. Remove one to add another.`;
  if (existing.some((p) => p.name.toLowerCase() === parsed.data.name.toLowerCase())) return "You already have that pillar.";
  const pillar = await db.contentPillar.create({
    data: { organizationId, userId: user.id, ...parsed.data, position: Math.max(-1, ...existing.map((p) => p.position)) + 1 },
  });
  await generateIdeas(organizationId, user, pillar);
  revalidatePath("/ideas");
  revalidatePath("/team");
  return null;
}

export async function updatePillar(id: string, input: z.input<typeof pillarSchema>): Promise<string | null> {
  const { pillar } = await ownPillar(id);
  const parsed = pillarSchema.safeParse(input);
  if (!parsed.success) return parsed.error.issues[0].message;
  await db.contentPillar.update({ where: { id: pillar.id }, data: parsed.data });
  revalidatePath("/ideas");
  revalidatePath("/team");
  return null;
}

export async function removePillar(id: string) {
  const { pillar } = await ownPillar(id);
  await db.contentPillar.delete({ where: { id: pillar.id } });
  revalidatePath("/ideas");
  revalidatePath("/team");
}

// Replaces the pillar's open ideas with new ones. Old ideas stay as history, so the next round
// rotates to new angles and doesn't repeat them.
export async function refreshIdeas(id: string) {
  const { user, organizationId, pillar } = await ownPillar(id);
  await db.postIdea.updateMany({ where: { pillarId: pillar.id, status: "new" }, data: { status: "replaced" } });
  await generateIdeas(organizationId, user, pillar);
  revalidatePath("/ideas");
}

async function ownIdea(id: string) {
  const { user, organizationId } = await getMember();
  const idea = await db.postIdea.findFirst({ where: { id, organizationId, userId: user.id }, include: { pillar: { select: { name: true } } } });
  if (!idea) throw new Error("That idea is no longer available.");
  return { user, organizationId, idea };
}

export async function dismissIdea(id: string) {
  const { idea } = await ownIdea(id);
  await db.postIdea.update({ where: { id: idea.id }, data: { status: "dismissed" } });
  revalidatePath("/ideas");
}

// Turns an idea into a private draft and opens it. Nothing is posted.
export async function draftFromIdea(id: string) {
  const { user, organizationId, idea } = await ownIdea(id);
  const draft = await db.draft.create({
    data: {
      organizationId,
      userId: user.id,
      network: idea.network,
      title: idea.hook,
      text: idea.text,
      inspiration: `An idea from your "${idea.pillar.name}" pillar:\n\n${idea.hook}`,
      ideaId: idea.id,
    },
  });
  await db.postIdea.update({ where: { id: idea.id }, data: { status: "drafted" } });
  revalidatePath("/ideas");
  redirect(`/drafts/${draft.id}`);
}
