import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { refreshAllDiscover } from "@/lib/discover/refresh";
import { refreshAllEngage } from "@/lib/engage/list";
import { publishDueShares } from "@/lib/jobs/publish-due";
import { sendBoostEmails } from "@/lib/boost/nudges";
import { syncMetrics } from "@/lib/jobs/sync-metrics";
import { syncWarmLeads } from "@/lib/warm-leads/sync";

// Background jobs, called by a scheduler with `Authorization: Bearer $CRON_SECRET` (Vercel Cron
// sends this header; elsewhere use any cron that can make an HTTP request).
//   /api/cron/publish  every minute: posts scheduled shares that are due
//   /api/cron/metrics  daily: reads post numbers and follower counts back from X and LinkedIn
//   /api/cron/discover daily: refreshes each workspace's Discover feed from its niche
//   /api/cron/boost    every minute: emails teammates about colleagues' new posts (teammate boost)
//   /api/cron/engage   daily at 10:05 UTC, just after the list rolls over: prepares each person's engagement list for the day
//   /api/cron/warm-leads daily: reads who liked, commented on or reposted teammates' recent posts
// The longest a job may run on Vercel Hobby and Pro with fluid compute. The warm-leads job stops
// itself a minute earlier (see its time budget).
export const maxDuration = 300;

const jobs = {
  publish: publishDueShares,
  metrics: syncMetrics,
  discover: refreshAllDiscover,
  engage: refreshAllEngage,
  boost: sendBoostEmails,
  "warm-leads": () => syncWarmLeads(),
};

export async function GET(request: NextRequest, ctx: RouteContext<"/api/cron/[job]">) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { job } = await ctx.params;
  if (!(job in jobs)) return Response.json({ error: "unknown job" }, { status: 404 });
  return Response.json(await jobs[job as keyof typeof jobs]());
}
