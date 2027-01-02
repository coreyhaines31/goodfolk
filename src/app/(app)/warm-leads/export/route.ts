import type { NextRequest } from "next/server";
import { getMember } from "@/lib/auth";
import { loadWeek } from "@/lib/warm-leads/load";
import { engagementsCsv, rollupCsv, rollupEngagers } from "@/lib/warm-leads/report";
import { isoDay, lastFullWeek, parseWeek } from "@/lib/warm-leads/week";

// The week's warm leads as a CSV: admins get the company rollup, members every engagement on
// their own posts. Scoped to the session's workspace like the page.
export async function GET(request: NextRequest) {
  const { user, organizationId, isAdmin } = await getMember();
  const now = new Date();
  const start = parseWeek(request.nextUrl.searchParams.get("week") ?? undefined, now) ?? lastFullWeek(now);
  const records = await loadWeek(organizationId, start, user.id, isAdmin ? undefined : user.id);
  const csv = isAdmin ? rollupCsv(rollupEngagers(records)) : engagementsCsv(records);
  const name = `goodfolk-warm-leads-${isoDay(start)}${isAdmin ? "" : "-mine"}.csv`;
  // The byte-order mark makes Excel read names with accents correctly.
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
