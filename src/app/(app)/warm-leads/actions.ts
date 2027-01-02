"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { syncWarmLeads } from "@/lib/warm-leads/sync";

// Reads engagers for the workspace's recent posts now instead of waiting for the daily job. Only
// reads; posts read in the last hour are skipped.
export async function checkEngagersNow() {
  const { organizationId } = await requireAdmin();
  const result = await syncWarmLeads({ organizationId });
  revalidatePath("/warm-leads");
  return result;
}
