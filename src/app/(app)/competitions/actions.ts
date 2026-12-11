"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { rules } from "@/lib/metrics";

const competitionSchema = z
  .object({
    name: z.string().trim().min(1, "Name the competition.").max(80),
    // Whole days, "YYYY-MM-DD", from the first day through the last. A competition runs on UTC
    // days, so every teammate sees the same period whatever their time zone.
    startsOn: z.iso.date({ error: "Pick a start date." }),
    endsOn: z.iso.date({ error: "Pick an end date." }),
    rule: z.enum(Object.keys(rules) as [keyof typeof rules, ...(keyof typeof rules)[]]),
    network: z.enum(["all", "linkedin", "twitter"]),
    prize: z
      .string()
      .trim()
      .max(120)
      .transform((s) => s || null),
  })
  .transform(({ startsOn, endsOn, ...c }) => ({
    ...c,
    startsAt: new Date(`${startsOn}T00:00:00Z`),
    endsAt: new Date(new Date(`${endsOn}T00:00:00Z`).getTime() + 86_400_000),
  }))
  .refine((c) => c.endsAt > c.startsAt, { error: "End on or after the start date." })
  .refine((c) => c.endsAt.getTime() - c.startsAt.getTime() <= 366 * 86_400_000, { error: "Keep it to a year or less." })
  // LinkedIn gives impressions only to apps approved for its Community Management API.
  .refine((c) => c.network !== "linkedin" || !["impressions", "impressions_per_follower", "engagement_rate"].includes(c.rule), {
    error: "LinkedIn impressions aren't available yet. Score LinkedIn on posts, engagements, or follower growth.",
  });

export async function createCompetition(input: z.input<typeof competitionSchema>): Promise<string | null> {
  const { user, organizationId } = await requireAdmin();
  const parsed = competitionSchema.safeParse(input);
  if (!parsed.success) return parsed.error.issues[0].message;
  const competition = await db.competition.create({ data: { ...parsed.data, organizationId, createdById: user.id } });
  revalidatePath("/leaderboard");
  redirect(`/competitions/${competition.id}`);
}

export async function deleteCompetition(id: string) {
  const { organizationId } = await requireAdmin();
  await db.competition.deleteMany({ where: { id, organizationId } });
  revalidatePath("/leaderboard");
  redirect("/competitions");
}

const adjustmentSchema = z.object({
  multiplier: z.coerce.number().min(0, "Use 0 or more.").max(100, "Keep the multiplier under 100."),
  bonus: z.coerce.number().min(-1e6).max(1e6),
  excluded: z.boolean(),
  note: z
    .string()
    .trim()
    .max(120)
    .transform((s) => s || null),
});

// Evens the field for one person in one competition, such as ×3 for someone just starting out.
export async function setAdjustment(competitionId: string, userId: string, input: z.input<typeof adjustmentSchema>): Promise<string | null> {
  const { organizationId } = await requireAdmin();
  const parsed = adjustmentSchema.safeParse(input);
  if (!parsed.success) return parsed.error.issues[0].message;
  // Both the competition and the person must belong to this workspace.
  const [competition, member] = await Promise.all([
    db.competition.findFirst({ where: { id: competitionId, organizationId }, select: { id: true } }),
    db.member.findUnique({ where: { organizationId_userId: { organizationId, userId } }, select: { id: true } }),
  ]);
  if (!competition || !member) return "That person or competition isn't in this workspace.";
  const data = parsed.data;
  if (data.multiplier === 1 && data.bonus === 0 && !data.excluded && !data.note) {
    await db.competitionAdjustment.deleteMany({ where: { competitionId, userId } });
  } else {
    await db.competitionAdjustment.upsert({ where: { competitionId_userId: { competitionId, userId } }, create: { competitionId, userId, ...data }, update: data });
  }
  revalidatePath(`/competitions/${competitionId}`);
  revalidatePath("/leaderboard");
  return null;
}
