import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { networks, type Network } from "@/lib/networks";
import { boostRecipients, commentDraft, EMAIL_WINDOW_MS, emailDecision, greeting, inFirstHour, publicAppUrl, SAME_AUTHOR_GAP_MS, sendBudgetMs, stillAllowed } from "./rules";
import { readUnsubscribeToken, unsubscribeToken } from "./token";

// Locks that keep boost emails in step with the choices that stop them. Each is a Postgres
// advisory lock held until its transaction ends.
// - The recipient's lock: the boost job holds it from its last check of a nudge until the email's
//   result is recorded, and every change to that person's boost preferences, nudge statuses or
//   membership takes it too, so an unsubscribe, dismissal or removal either lands before the check
//   or waits for the send.
// - The workspace switch lock: sends hold it shared and the admin switch takes it exclusively, so
//   turning boost off waits for emails already going out, and none starts after it.
export async function lockRecipient(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`boost-email:${userId}`}, 0))) AS locked`;
}

export async function lockSwitch(tx: Prisma.TransactionClient, organizationId: string, shared: boolean) {
  const key = `boost-switch:${organizationId}`;
  if (shared) await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock_shared(hashtextextended(${key}, 0))) AS locked`;
  else await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))) AS locked`;
}

// How long a lock may be waited for in this transaction. Past it, Postgres raises an error and
// the transaction rolls back without doing anything.
async function boundLockWaits(tx: Prisma.TransactionClient, ms: number) {
  await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = ${Math.floor(ms)}`);
}

// The boost job's transactions wait at most 5s for each lock and expire after 30s. A send waits
// for two locks (10s), so about 15s is left for the PostShiba request, which sendBudgetMs stops 5s
// before the transaction can expire and release the locks. A nudge the job couldn't lock in time
// stays waiting for the next run.
const JOB_TX = { timeout: 30_000, maxWait: 10_000 };
const JOB_LOCK_WAIT_MS = 5_000;
const SEND = { txTimeoutMs: JOB_TX.timeout, safetyMs: 5_000, sendTimeoutMs: 15_000, minMs: 2_000 };

// Changes that take these locks (preferences, unsubscribe, nudge status, removal, the switch) may
// wait out a whole send transaction, so they wait up to 35s for a lock and expire after 45s.
const WRITER_TX = { timeout: 45_000, maxWait: 10_000 };

// Runs `fn` in a transaction that first takes `lock`, for the writers above.
export function withBoostLock<T>(lock: (tx: Prisma.TransactionClient) => Promise<void>, fn: (tx: Prisma.TransactionClient) => Promise<T>) {
  return db.$transaction(async (tx) => {
    await boundLockWaits(tx, 35_000);
    await lock(tx);
    return fn(tx);
  }, WRITER_TX);
}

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
  if (!process.env.EMAIL_FROM) blockers.push("EMAIL_FROM, an address on your verified PostShiba domain (boost emails wait until it's set)");
  if (!publicAppUrl(process.env.BETTER_AUTH_URL)) blockers.push("BETTER_AUTH_URL, set to goodfolk's public https address, so links in emails work (boost emails wait until it is)");
  return blockers;
}

// What boost emails still need, in plain words, for admins. In-app nudges work without any of it.
export function boostEmailSetup() {
  const missing = emailBlockers();
  if (!process.env.CRON_SECRET) missing.push("CRON_SECRET, so the every-minute /api/cron/boost job can run");
  return missing;
}

// Who an unsubscribe link is for, or null when the link doesn't check out.
export function resolveUnsubscribe(token: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  return secret ? readUnsubscribeToken(token, secret) : null;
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
// Each nudge is decided and claimed in one transaction under its recipient's lock, so overlapping
// runs can't both count someone under the cap and both send. Then, under that lock again (see
// lockRecipient), the job checks the switch, membership, preferences and the nudge's status once
// more and sends only if it's still allowed, keeping the lock until the result is recorded. A failed
// email is logged and never retried, so nobody gets a pile of late emails.
export async function sendBoostEmails() {
  // Past the first hour, no email goes out whatever happens next.
  const { count: late } = await db.boostNudge.updateMany({
    where: { emailStatus: null, createdAt: { lt: new Date(Date.now() - EMAIL_WINDOW_MS) } },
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
      commentDraft: true,
      createdAt: true,
      user: { select: { name: true, email: true } },
      share: { select: { userId: true, network: true, text: true, externalUrl: true, user: { select: { name: true } } } },
      organization: { select: { name: true } },
    },
  });

  const counts = { late, sent: 0, failed: 0, unconfirmed: 0, skipped: 0 };
  for (const nudge of pending) {
    let decision: string | null;
    try {
      decision = await db.$transaction(async (tx) => {
        await boundLockWaits(tx, JOB_LOCK_WAIT_MS);
        await lockRecipient(tx, nudge.userId);
        // Read after the lock: a run that held it has committed its claims by now.
        const now = new Date();
        const who = { organizationId_userId: { organizationId: nudge.organizationId, userId: nudge.userId } };
        const current = await tx.boostNudge.findUnique({ where: { id: nudge.id }, select: { status: true, emailStatus: true } });
        if (!current || current.emailStatus !== null) return null;
        const settings = await tx.boostSettings.findUnique({ where: { organizationId: nudge.organizationId }, select: { enabled: true } });
        const member = await tx.member.findUnique({ where: who, select: { id: true } });
        const pref = await tx.boostPreference.findUnique({ where: who, select: { emails: true, nudges: true } });
        const emailed = { userId: nudge.userId, emailStatus: { in: ["sending", "sent"] } };
        const sentLastDay = await tx.boostNudge.count({ where: { ...emailed, emailedAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) } } });
        const sameAuthor = await tx.boostNudge.count({
          where: { ...emailed, emailedAt: { gte: new Date(now.getTime() - SAME_AUTHOR_GAP_MS) }, share: { userId: nudge.share.userId } },
        });
        const d = emailDecision({
          now,
          createdAt: nudge.createdAt,
          boostOn: settings?.enabled ?? false,
          onTeam: !!member,
          status: current.status,
          emailsOn: pref?.emails ?? true,
          nudgesOn: pref?.nudges ?? true,
          sentLastDay,
          sentSameAuthorRecently: sameAuthor > 0,
        });
        // Claim only a nudge that's still waiting and still "new"; record a skip on any waiting one.
        const { count } = await tx.boostNudge.updateMany({
          where: d === "send" ? { id: nudge.id, emailStatus: null, status: "new" } : { id: nudge.id, emailStatus: null },
          data: d === "send" ? { emailStatus: "sending", emailedAt: now } : { emailStatus: d },
        });
        return count ? d : null;
      }, JOB_TX);
    } catch (err) {
      // One nudge failing doesn't stop the rest; it stays waiting for the next run.
      console.error("Couldn't process boost nudge", nudge.id, err);
      continue;
    }
    if (decision === null) continue;
    if (decision !== "send") {
      counts.skipped++;
      continue;
    }

    const author = nudge.share.user.name;
    const label = networks[nudge.share.network as Network]?.label ?? nudge.share.network;
    // Set once the PostShiba request starts: before that, nothing went out.
    let sendStarted = false;
    try {
      // Check again, and send, under the recipient's lock and the switch's shared lock: anything
      // that would stop this email either committed before this check or waits until it's sent.
      const outcome = await db.$transaction(async (tx) => {
        const txStartedAt = Date.now();
        await boundLockWaits(tx, JOB_LOCK_WAIT_MS);
        await lockRecipient(tx, nudge.userId);
        await lockSwitch(tx, nudge.organizationId, true);
        const who = { organizationId_userId: { organizationId: nudge.organizationId, userId: nudge.userId } };
        const current = await tx.boostNudge.findUnique({ where: { id: nudge.id }, select: { status: true, emailStatus: true } });
        if (current?.emailStatus !== "sending") return null;
        const settings = await tx.boostSettings.findUnique({ where: { organizationId: nudge.organizationId }, select: { enabled: true } });
        const member = await tx.member.findUnique({ where: who, select: { id: true } });
        const pref = await tx.boostPreference.findUnique({ where: who, select: { emails: true, nudges: true } });
        const allowed = stillAllowed({
          boostOn: settings?.enabled ?? false,
          onTeam: !!member,
          status: current.status,
          emailsOn: pref?.emails ?? true,
          nudgesOn: pref?.nudges ?? true,
        });
        const stop = allowed !== "send" ? allowed : !inFirstHour(nudge.createdAt, new Date()) ? "too_late" : null;
        if (stop) {
          // Not sent, so it no longer counts against the caps.
          await tx.boostNudge.update({ where: { id: nudge.id }, data: { emailStatus: stop, emailedAt: null } });
          return stop;
        }
        const budget = sendBudgetMs({ ...SEND, txStartedAt, now: Date.now() });
        if (!budget) throw new Error("Too little time left in the transaction to send");
        sendStarted = true;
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
            signal: AbortSignal.timeout(budget),
          });
        } catch (err) {
          // A request we gave up on may still have been delivered: leave it "sending", which counts
          // against the caps and is never sent again.
          if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
            console.error("Boost email timed out; it may have gone out", nudge.id);
            return "unconfirmed";
          }
          console.error("Boost email failed", nudge.id, err);
          await tx.boostNudge.update({ where: { id: nudge.id }, data: { emailStatus: "failed" } });
          return "failed";
        }
        await tx.boostNudge.update({ where: { id: nudge.id }, data: { emailStatus: "sent" } });
        return "sent";
      }, JOB_TX);
      if (outcome === "sent") counts.sent++;
      else if (outcome === "failed") counts.failed++;
      else if (outcome === "unconfirmed") counts.unconfirmed++;
      else if (outcome) counts.skipped++;
    } catch (err) {
      console.error("Couldn't finish boost email", nudge.id, err);
      // Nothing went out (a lock wasn't free in time, or too little time was left): put the claim
      // back so the next run tries again. Once the request started, it stays "sending": counted
      // against the caps and never sent again.
      if (!sendStarted) {
        await db.boostNudge
          .updateMany({ where: { id: nudge.id, emailStatus: "sending" }, data: { emailStatus: null, emailedAt: null } })
          .catch((e) => console.error("Couldn't release boost claim", nudge.id, e));
      }
    }
  }
  return { pending: pending.length, ...counts };
}
