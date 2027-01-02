import "server-only";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { networks, type Network } from "@/lib/networks";
import { boostRecipients, commentDraft, EMAIL_WINDOW_MS, emailDecision, greeting, publicAppUrl, SAME_AUTHOR_GAP_MS } from "./rules";
import { readUnsubscribeToken, unsubscribeToken } from "./token";

// Teammate boost: when someone publishes, their teammates get a nudge in the app (and an email
// from the boost job) to react and comment in the first hour, with a comment draft they edit and
// post themselves. Nothing here reacts, comments or posts for anyone.

export async function boostEnabled(organizationId: string) {
  const settings = await db.boostSettings.findUnique({ where: { organizationId }, select: { enabled: true } });
  return settings?.enabled ?? false;
}

// Creates the nudges for a share goodfolk just published. Only shares with a link to the live post
// qualify: a click on "Open in LinkedIn" doesn't tell us whether they posted or where. Never
// throws: a boost problem must never turn a successful post into an error.
export async function nudgeTeammates(shareId: string) {
  try {
    const share = await db.share.findUnique({
      where: { id: shareId },
      select: { id: true, organizationId: true, userId: true, network: true, text: true, externalUrl: true, user: { select: { name: true } } },
    });
    if (!share?.externalUrl || !(await boostEnabled(share.organizationId))) return 0;
    const { organizationId } = share;
    const [members, optedOut, existing] = await Promise.all([
      db.member.findMany({ where: { organizationId }, select: { userId: true } }),
      db.boostPreference.findMany({ where: { organizationId, nudges: false }, select: { userId: true } }),
      db.boostNudge.findMany({ where: { shareId }, select: { userId: true } }),
    ]);
    const recipients = boostRecipients({
      authorId: share.userId,
      memberIds: members.map((m) => m.userId),
      nudgesOff: new Set(optedOut.map((p) => p.userId)),
      alreadyNudged: new Set(existing.map((n) => n.userId)),
    });
    if (!recipients.length) return 0;
    const { count } = await db.boostNudge.createMany({
      data: recipients.map((userId) => ({
        organizationId,
        shareId,
        userId,
        commentDraft: commentDraft({ authorName: share.user.name, text: share.text, network: share.network as Network, seed: `${userId}:${shareId}` }),
      })),
      // The unique (share, teammate) index is the last word on duplicates, even under a race.
      skipDuplicates: true,
    });
    return count;
  } catch (err) {
    console.error("Couldn't create boost nudges for share", shareId, err);
    return 0;
  }
}

// What stops boost emails from really going out. While any of these holds, the boost job leaves
// nudges waiting (they still show in the app), so they go out once it's fixed, if still in time.
function emailBlockers() {
  const blockers: string[] = [];
  if (!process.env.POSTSHIBA_API_KEY) blockers.push("POSTSHIBA_API_KEY, so emails can send (without it, boost emails wait instead of sending)");
  if (!publicAppUrl(process.env.BETTER_AUTH_URL)) blockers.push("BETTER_AUTH_URL, set to goodfolk's public https address, so links in emails work (boost emails wait until it is)");
  return blockers;
}

// What boost emails still need, in plain words, for admins. In-app nudges work without any of it.
export function boostEmailSetup() {
  const missing = emailBlockers();
  if (process.env.POSTSHIBA_API_KEY && !process.env.EMAIL_FROM) missing.push("EMAIL_FROM, an address on your verified PostShiba domain");
  if (!process.env.CRON_SECRET) missing.push("CRON_SECRET, so the every-minute /api/cron/boost job can run");
  return missing;
}

// Who an unsubscribe link is for. Links from before the token named the person carry a nudge ID,
// and work while that nudge exists.
export async function resolveUnsubscribe(token: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  const target = secret ? readUnsubscribeToken(token, secret) : null;
  if (!target) return null;
  if (!("nudgeId" in target)) return target;
  return db.boostNudge.findUnique({ where: { id: target.nudgeId }, select: { organizationId: true, userId: true } });
}

// A link that turns boost emails off without signing in. Without a secret to sign it, the email
// points to the Boost page instead, where they can turn emails off once signed in.
function optOutUrl(base: string, organizationId: string, userId: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  return secret ? `${base}/boost-unsubscribe?t=${unsubscribeToken(organizationId, userId, secret)}` : `${base}/boost#preferences`;
}

const quoteBlock = (text: string | null) => {
  if (!text) return "";
  const flat = text.replace(/\s+/g, " ").trim();
  return `\n"${flat.length > 280 ? `${flat.slice(0, 280).replace(/\s+\S*$/, "")}…` : flat}"\n`;
};

// Emails every nudge that's waiting, or records why it won't get one (opted out, over the cap, the
// first hour is over, boost turned off, left the team, already handled). Run it every minute.
// Each recipient's cap check and claim happen in one transaction under a lock on that person, so
// overlapping runs can't both count them under the cap and both send. A failed email is logged and
// never retried, so nobody gets a pile of late emails.
export async function sendBoostEmails(now = new Date()) {
  // Past the first hour, no email goes out whatever happens next.
  const { count: late } = await db.boostNudge.updateMany({
    where: { emailStatus: null, createdAt: { lt: new Date(now.getTime() - EMAIL_WINDOW_MS) } },
    data: { emailStatus: "too_late" },
  });
  const blocked = emailBlockers();
  if (blocked.length) return { late, waiting: await db.boostNudge.count({ where: { emailStatus: null } }), blocked };
  const base = publicAppUrl(process.env.BETTER_AUTH_URL)!;

  const pending = await db.boostNudge.findMany({
    where: { emailStatus: null },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: {
      id: true,
      organizationId: true,
      userId: true,
      status: true,
      commentDraft: true,
      createdAt: true,
      user: { select: { name: true, email: true } },
      share: { select: { userId: true, network: true, text: true, externalUrl: true, user: { select: { name: true } } } },
      organization: { select: { name: true } },
    },
  });

  const boostOn = new Map<string, boolean>();
  const counts = { late, sent: 0, failed: 0, skipped: 0 };
  for (const nudge of pending) {
    try {
      if (!boostOn.has(nudge.organizationId)) boostOn.set(nudge.organizationId, await boostEnabled(nudge.organizationId));
      const who = { organizationId_userId: { organizationId: nudge.organizationId, userId: nudge.userId } };
      const [member, pref] = await Promise.all([
        db.member.findUnique({ where: who, select: { id: true } }),
        db.boostPreference.findUnique({ where: who }),
      ]);
      // null: another run got to this nudge first.
      const decision = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`boost-email:${nudge.userId}`}, 0))) AS locked`;
        const emailed = { userId: nudge.userId, emailStatus: { in: ["sending", "sent"] } };
        const sentLastDay = await tx.boostNudge.count({ where: { ...emailed, emailedAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) } } });
        const sameAuthor = await tx.boostNudge.count({
          where: { ...emailed, emailedAt: { gte: new Date(now.getTime() - SAME_AUTHOR_GAP_MS) }, share: { userId: nudge.share.userId } },
        });
        const d = emailDecision({
          now,
          createdAt: nudge.createdAt,
          boostOn: boostOn.get(nudge.organizationId)!,
          onTeam: !!member,
          status: nudge.status,
          emailsOn: pref?.emails ?? true,
          nudgesOn: pref?.nudges ?? true,
          sentLastDay,
          sentSameAuthorRecently: sameAuthor > 0,
        });
        const { count } = await tx.boostNudge.updateMany({
          where: { id: nudge.id, emailStatus: null },
          data: d === "send" ? { emailStatus: "sending", emailedAt: now } : { emailStatus: d },
        });
        return count ? d : null;
      });
      if (decision === null) continue;
      if (decision !== "send") {
        counts.skipped++;
        continue;
      }

      const author = nudge.share.user.name;
      const label = networks[nudge.share.network as Network]?.label ?? nudge.share.network;
      try {
        await sendEmail({
          to: nudge.user.email,
          subject: `${author} just posted on ${label}. Give it a boost?`,
          text:
            `${greeting(nudge.user.name)}\n\n` +
            `${author} posted on ${label}. Reactions and comments in the first hour help a post reach more people.\n` +
            `${quoteBlock(nudge.share.text)}\n` +
            `Open the post:\n${nudge.share.externalUrl}\n\n` +
            `A comment to start from. Make it sound like you, then post it yourself (goodfolk never comments for you):\n\n${nudge.commentDraft}\n\n` +
            `All your teammates' new posts:\n${base}/boost\n\n` +
            `--\nYou get this because teammate boost is on in ${nudge.organization.name}'s goodfolk. At most a few a day.\n` +
            `Stop these emails: ${optOutUrl(base, nudge.organizationId, nudge.userId)}\n`,
        });
        await db.boostNudge.update({ where: { id: nudge.id }, data: { emailStatus: "sent" } });
        counts.sent++;
      } catch (err) {
        console.error("Boost email failed", nudge.id, err);
        await db.boostNudge.update({ where: { id: nudge.id }, data: { emailStatus: "failed" } });
        counts.failed++;
      }
    } catch (err) {
      // One nudge failing doesn't stop the rest; it stays waiting for the next run.
      console.error("Couldn't process boost nudge", nudge.id, err);
    }
  }
  return { pending: pending.length, ...counts };
}
