"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth, canCreateWorkspace, getSession } from "@/lib/auth";

const nameSchema = z.string().trim().min(1, "Name your workspace.").max(60, "Keep it under 60 characters.");

function slugify(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "team";
  return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}

// Creates a workspace with the caller as owner and switches the session into it.
export async function createWorkspace(_prev: string | null, form: FormData) {
  const { user } = await getSession();
  if (!canCreateWorkspace(user.email)) return "Ask your goodfolk admin to invite you.";
  const name = nameSchema.safeParse(form.get("name"));
  if (!name.success) return name.error.issues[0].message;
  await auth.api.createOrganization({ body: { name: name.data, slug: slugify(name.data) }, headers: await headers() });
  revalidatePath("/", "layout");
  redirect("/");
}

// Better Auth refuses workspaces the caller isn't a member of.
export async function switchWorkspace(organizationId: string) {
  await auth.api.setActiveOrganization({ body: { organizationId }, headers: await headers() });
  revalidatePath("/", "layout");
  redirect("/");
}
