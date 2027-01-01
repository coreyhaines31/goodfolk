"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { refreshDiscover } from "@/lib/discover/refresh";

export type SettingsResult = { ok: boolean; message: string } | null;

// One entry per line (and per comma where entries are short), trimmed, deduplicated.
const list = (max: number, each: number, splitCommas: boolean) =>
  z
    .string()
    .transform((s) => [...new Set(s.split(splitCommas ? /[\n,]/ : /\n/).map((x) => x.trim()).filter(Boolean))])
    .pipe(z.array(z.string().max(each, `Keep each entry under ${each} characters.`)).max(max, `Use ${max} entries or fewer.`));

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .transform((s) => s || null);

const messagingSchema = z.object({
  companyDescription: text(1000),
  audience: text(300),
  talkingPoints: list(12, 240, false),
  avoidTopics: list(20, 80, true),
});

// Company messaging keeps everyone's pillars and post ideas on message. Admins only.
export async function saveMessaging(_prev: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { organizationId } = await requireAdmin();
  const parsed = messagingSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  await db.workspaceSettings.upsert({ where: { organizationId }, create: { organizationId, ...parsed.data }, update: parsed.data });
  revalidatePath("/settings");
  revalidatePath("/ideas");
  return { ok: true, message: "Saved. New ideas will use it." };
}

const nicheSchema = z.object({
  nicheTopics: list(10, 60, true),
  nicheKeywords: list(20, 60, true),
  watchedAccounts: z
    .string()
    .transform((s) => [...new Set(s.split(/[\n,\s]+/).map((x) => x.trim()).filter(Boolean))])
    .pipe(
      z
        .array(z.string().regex(/^(@?[A-Za-z0-9_]{1,15}|(https?:\/\/)?([a-z]{2,3}\.)?(www\.)?(x|twitter|linkedin)\.com\/\S+)$/i, "Use @handle or a full x.com or linkedin.com link for each account."))
        .max(20, "Watch 20 accounts or fewer."),
    ),
});

// The niche Discover searches. Saving refreshes the feed so admins see the result right away.
export async function saveNiche(_prev: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { organizationId } = await requireAdmin();
  const parsed = nicheSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  await db.workspaceSettings.upsert({ where: { organizationId }, create: { organizationId, ...parsed.data }, update: parsed.data });
  const { fetched, errors } = await refreshDiscover(organizationId);
  revalidatePath("/settings");
  revalidatePath("/discover");
  return errors
    ? { ok: false, message: "Saved, but part of the refresh failed. Discover shows the details." }
    : { ok: true, message: `Saved. Discover found ${fetched} breakout ${fetched === 1 ? "post" : "posts"}.` };
}

export async function unhideAuthor(authorKey: string) {
  const { organizationId } = await requireAdmin();
  const settings = await db.workspaceSettings.findUnique({ where: { organizationId }, select: { hiddenAuthors: true } });
  if (!settings) return;
  await db.workspaceSettings.update({ where: { organizationId }, data: { hiddenAuthors: settings.hiddenAuthors.filter((k) => k !== authorKey) } });
  revalidatePath("/settings");
  revalidatePath("/discover");
}
