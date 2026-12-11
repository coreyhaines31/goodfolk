import "server-only";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { linkedinFollowers, linkedinRecentPosts, matchLinkedInPost, tregConfigured } from "@/lib/treg";

// Reads numbers back once a day for posts goodfolk published in the last 30 days, and samples
// each connected person's follower count. X: the person's own token (about $0.001 a read).
// LinkedIn: Treg, only when TREG_API_KEY is set; impressions stay null until LinkedIn approves
// the Community Management API.
const WINDOW_DAYS = 30;

export async function syncMetrics(now = new Date()) {
  const since = new Date(now.getTime() - WINDOW_DAYS * 86_400_000);
  const today = new Date(now.toISOString().slice(0, 10));
  const result = { x: { users: 0, posts: 0, errors: 0 }, linkedin: { users: 0, posts: 0, errors: 0, skipped: !tregConfigured() } };

  // ---------- X ----------
  const xAccounts = await db.account.findMany({ where: { providerId: "twitter" }, select: { id: true, userId: true } });
  for (const account of xAccounts) {
    try {
      const { accessToken } = await auth.api.getAccessToken({ body: { accountId: account.id, userId: account.userId } });
      const headers = { Authorization: `Bearer ${accessToken}` };

      const me = await fetch("https://api.x.com/2/users/me?user.fields=public_metrics", { headers });
      if (me.ok) {
        const { data } = (await me.json()) as { data?: { public_metrics?: { followers_count?: number } } };
        const followers = data?.public_metrics?.followers_count;
        if (typeof followers === "number") await sampleFollowers(account.userId, "twitter", followers, today);
      }

      const shares = await db.share.findMany({
        where: { userId: account.userId, network: "twitter", method: "api", externalId: { not: null }, createdAt: { gte: since } },
        select: { id: true, externalId: true },
      });
      // X takes up to 100 IDs per lookup.
      for (let i = 0; i < shares.length; i += 100) {
        const batch = shares.slice(i, i + 100);
        const res = await fetch(`https://api.x.com/2/tweets?ids=${batch.map((s) => s.externalId).join(",")}&tweet.fields=public_metrics`, { headers });
        if (!res.ok) throw new Error(`X returned ${res.status}`);
        const { data = [] } = (await res.json()) as {
          data?: { id: string; public_metrics?: { impression_count?: number; like_count?: number; reply_count?: number; retweet_count?: number; quote_count?: number } }[];
        };
        for (const tweet of data) {
          const share = batch.find((s) => s.externalId === tweet.id);
          const m = tweet.public_metrics;
          if (!share || !m) continue;
          await db.share.update({
            where: { id: share.id },
            data: {
              impressions: m.impression_count ?? null,
              likes: m.like_count ?? null,
              comments: m.reply_count ?? null,
              reposts: (m.retweet_count ?? 0) + (m.quote_count ?? 0),
              metricsAt: now,
            },
          });
          result.x.posts++;
        }
      }
      result.x.users++;
    } catch (err) {
      console.error("X metrics", account.userId, err);
      result.x.errors++;
    }
  }

  // ---------- LinkedIn (Treg) ----------
  if (tregConfigured()) {
    const people = await db.user.findMany({
      where: { linkedinUrl: { not: null }, accounts: { some: { providerId: "linkedin" } } },
      select: { id: true, linkedinUrl: true },
    });
    for (const person of people) {
      try {
        const followers = await linkedinFollowers(person.linkedinUrl!);
        if (followers !== null) await sampleFollowers(person.id, "linkedin", followers, today);

        const shares = await db.share.findMany({
          where: { userId: person.id, network: "linkedin", method: "api", createdAt: { gte: since } },
          select: { id: true, externalId: true, text: true },
        });
        if (shares.length > 0) {
          const rows = await linkedinRecentPosts(person.linkedinUrl!);
          for (const share of shares) {
            const row = matchLinkedInPost(rows, share);
            if (!row) continue;
            await db.share.update({
              where: { id: share.id },
              data: { likes: row.likes, comments: row.comments, reposts: row.reposts, metricsAt: now },
            });
            result.linkedin.posts++;
          }
        }
        result.linkedin.users++;
      } catch (err) {
        console.error("LinkedIn metrics", person.id, err);
        result.linkedin.errors++;
      }
    }
  }

  return result;
}

function sampleFollowers(userId: string, network: string, followers: number, sampledOn: Date) {
  return db.followerSample.upsert({
    where: { userId_network_sampledOn: { userId, network, sampledOn } },
    create: { userId, network, followers, sampledOn },
    update: { followers },
  });
}
