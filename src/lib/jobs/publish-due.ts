import "server-only";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { lostTrack, networks, type Network } from "@/lib/networks";
import { clearedNote, clearOthers, draftPosting, holdUncertain, lockDraft, publishShare, type PublishResult } from "@/lib/publish";

// Publishes every scheduled share whose time has come. Run it every minute. Each row is claimed
// with a conditional update first, so two overlapping runs never post the same thing twice.
const dueInclude = { post: true, draft: { select: { title: true } }, user: { select: { email: true, name: true } } } as const;

export async function publishDueShares(now = new Date()) {
  // A row stuck in "posting" means a run or a "Post now" died mid-post. Unless its share was
  // recorded, we can't tell whether the network got it, so we fail it rather than risk a double post.
  const stale = { lt: new Date(now.getTime() - 15 * 60_000) };
  const stuck = await db.scheduledShare.findMany({
    where: { status: "posting", updatedAt: stale },
    orderBy: { updatedAt: "asc" },
    select: {
      id: true,
      organizationId: true,
      draftId: true,
      postId: true,
      userId: true,
      network: true,
      updatedAt: true,
      post: { select: { title: true } },
      draft: { select: { title: true } },
      user: { select: { email: true, name: true } },
    },
  });
  for (const row of stuck) {
    // One row failing doesn't stop the rest; it's retried on the next run.
    try {
      // null when it went out or something else resolved it; else how many schedules it cleared.
      const unsure = await db.$transaction(async (tx) => {
        if (row.draftId) await lockDraft(tx, row.draftId);
        // A share of the same draft recorded since it started posting (a minute early, for clock
        // skew), and not already credited to another scheduled row, means it went out. An admin
        // post's shares get no lookback: "Post to" shares of it are never linked to a row.
        const target = row.draftId ? { draftId: row.draftId } : row.postId ? { postId: row.postId } : null;
        const candidates = target
          ? await tx.share.findMany({
              where: {
                ...target,
                userId: row.userId,
                network: row.network,
                method: "api",
                createdAt: { gte: new Date(row.updatedAt.getTime() - (row.draftId ? 60_000 : 0)) },
              },
              orderBy: { createdAt: "desc" },
              select: { id: true },
            })
          : [];
        const linked = candidates.length
          ? await tx.scheduledShare.findMany({ where: { shareId: { in: candidates.map((c) => c.id) } }, select: { shareId: true } })
          : [];
        const share = candidates.find((c) => !linked.some((l) => l.shareId === c.id));
        // Only while it's still the attempt we looked up: a run or retry since then keeps its result.
        const { count } = await tx.scheduledShare.updateMany({
          where: { id: row.id, status: "posting", updatedAt: row.updatedAt },
          data: share ? { status: "posted", shareId: share.id, error: null } : { status: "failed", error: lostTrack },
        });
        if (count === 0) return null;
        // Either way this row is the draft's one record of the attempt: it went out, or it's the one
        // failed row (with the text and network tried) for the teammate to check. Nothing else of
        // the draft may go out on its own.
        const cleared = row.draftId ? await clearOthers(tx, row.draftId, row.id) : 0;
        return share ? null : cleared;
      });
      if (unsure === null) continue;
      const member = await db.member.findUnique({ where: { organizationId_userId: { organizationId: row.organizationId, userId: row.userId } } });
      if (member) await notifyUnconfirmed(row.user, networks[row.network as Network].label, row.post?.title ?? row.draft?.title ?? "your own post", unsure);
    } catch (err) {
      console.error("Couldn't resolve stuck post", row.id, err);
    }
  }

  const due = await db.scheduledShare.findMany({
    // A draft's rows wait while the draft is going out; leave them out so they don't fill the batch.
    where: { status: "scheduled", scheduledFor: { lte: now }, OR: [{ draftId: null }, { draft: { scheduled: { none: { status: "posting" } } } }] },
    orderBy: { scheduledFor: "asc" },
    take: 50,
    select: { id: true },
  });

  let posted = 0;
  let failed = 0;
  for (const { id } of due) {
    // Claim it only if it's still due and waiting, and, for a draft, nothing else of that draft is
    // going out (the row then stays "scheduled").
    const claimed = await db.$transaction(async (tx) => {
      const row = await tx.scheduledShare.findFirst({ where: { id, status: "scheduled", scheduledFor: { lte: now } }, select: { draftId: true } });
      if (!row) return false;
      if (row.draftId && (await lockDraft(tx, row.draftId)) && (await draftPosting(tx, row.draftId))) return false;
      const { count } = await tx.scheduledShare.updateMany({ where: { id, draftId: row.draftId, status: "scheduled", scheduledFor: { lte: now } }, data: { status: "posting" } });
      return count > 0;
    });
    if (!claimed) continue;
    // It may have been edited since the due query; post what it holds now. Claimed, it can't change.
    const item = await db.scheduledShare.findUniqueOrThrow({ where: { id }, include: dueInclude });

    // Never post for someone who has left the workspace, a post an admin pulled, or a deleted draft.
    const member = await db.member.findUnique({ where: { organizationId_userId: { organizationId: item.organizationId, userId: item.userId } } });
    const result: PublishResult = !member
      ? { ok: false, error: "You're no longer on this team." }
      : item.post?.archivedAt
        ? { ok: false, error: "An admin archived this post before it went out." }
        : !item.post && !item.draftId
          ? { ok: false, error: "You deleted the draft this post came from." }
          : await publishShare({
              organizationId: item.organizationId,
              userId: item.userId,
              post: item.post,
              draftId: item.draftId,
              network: item.network as Network,
              text: item.text,
            });

    if (result.ok) {
      posted++;
      const { draftId } = item;
      if (!draftId) {
        await db.scheduledShare.update({ where: { id: item.id }, data: { status: "posted", shareId: result.shareId, error: null } });
        continue;
      }
      // It went out: drop the draft's other waiting rows, like "Post now" and retries do, so it
      // can't go out again. Failing here must not stop the run; the sweep finds the share.
      try {
        await db.$transaction(async (tx) => {
          await lockDraft(tx, draftId);
          await tx.scheduledShare.update({ where: { id: item.id }, data: { status: "posted", shareId: result.shareId, error: null } });
          await clearOthers(tx, draftId, item.id);
        });
      } catch (err) {
        console.error("Couldn't mark scheduled draft post as posted", item.id, err);
      }
      continue;
    }
    failed++;
    // It may have gone out: fail it without claiming it didn't (a "couldn't confirm" email, not
    // "didn't go out"), and make it the draft's one failed row so nothing else of it posts on its own.
    const label = networks[item.network as Network].label;
    const title = item.post?.title ?? item.draft?.title ?? "your own post";
    if (result.unknownOutcome) {
      try {
        const cleared = await holdUncertain(item.id, item.draftId, result.error);
        if (cleared !== null) await notifyUnconfirmed(item.user, label, title, cleared);
      } catch (err) {
        // The row stays "posting"; the sweep fails it, clears the draft's other rows, and emails.
        console.error("Couldn't hold unconfirmed post", item.id, err);
      }
      continue;
    }
    await db.scheduledShare.update({ where: { id: item.id }, data: { status: "failed", error: result.error } });
    if (member) await notify(item.user, `Your ${label} post didn't go out`, `Your scheduled ${label} post for "${title}" didn't go out:\n${result.error}\n\nYour text is saved. Fix it, reschedule it, or post it now from your week.`);
  }
  return { due: due.length, posted, failed };
}

function notifyUnconfirmed(user: { email: string; name: string }, label: string, title: string, cleared: number) {
  return notify(
    user,
    `We couldn't confirm your ${label} post went out`,
    `Your ${label} post for "${title}" may have gone out, but ${label} didn't confirm it.\n` + `Check your profile before posting it again.${clearedNote(cleared)}`,
  );
}

async function notify(user: { email: string; name: string }, subject: string, body: string) {
  const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  try {
    await sendEmail({ to: user.email, subject, text: `Hi ${user.name.split(" ")[0]},\n\n${body}\n\nYour week:\n${base}/plan\n` });
  } catch (err) {
    console.error(err);
  }
}
