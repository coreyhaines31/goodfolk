import "server-only";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { networks, type Network } from "@/lib/networks";
import { draftPosting, lockDraft, publishShare } from "@/lib/publish";

// Publishes every scheduled share whose time has come. Run it every minute. Each row is claimed
// with a conditional update first, so two overlapping runs never post the same thing twice.
export async function publishDueShares(now = new Date()) {
  // A row stuck in "posting" means a run or a "Post now" died mid-post. Unless its share was
  // recorded, we can't tell whether the network got it, so we fail it rather than risk a double post.
  const stale = { lt: new Date(now.getTime() - 15 * 60_000) };
  const lost = "goodfolk lost track of this post. Check your profile before posting it again.";
  await db.scheduledShare.updateMany({ where: { status: "posting", updatedAt: stale, draftId: null }, data: { status: "failed", error: lost } });
  const stuck = await db.scheduledShare.findMany({
    where: { status: "posting", updatedAt: stale, draftId: { not: null } },
    select: { id: true, draftId: true, userId: true, network: true, createdAt: true, updatedAt: true, scheduledFor: true },
  });
  for (const row of stuck) {
    const draftId = row.draftId!;
    await db.$transaction(async (tx) => {
      await lockDraft(tx, draftId);
      if (!(await tx.scheduledShare.count({ where: { id: row.id, status: "posting", updatedAt: stale } }))) return;
      const others = { draftId, id: { not: row.id }, status: { in: ["scheduled", "failed"] } };
      // A share recorded since it started posting (a minute early, for clock skew) means it went
      // out: mark it posted and drop the draft's other waiting rows, like "Post now" does.
      const share = await tx.share.findFirst({
        where: { draftId, userId: row.userId, network: row.network, method: "api", createdAt: { gte: new Date(row.updatedAt.getTime() - 60_000) } },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      if (share) {
        await tx.scheduledShare.update({ where: { id: row.id }, data: { status: "posted", shareId: share.id, error: null } });
        await tx.scheduledShare.deleteMany({ where: others });
        return;
      }
      // Unknown outcome: leave exactly one failed row for the teammate to check, so a retry can
      // post it at most once. A "Post now" claim is created already posting, so its scheduledFor
      // is its creation time; a scheduled row is always at least a minute ahead of it.
      const rest = await tx.scheduledShare.findMany({ where: others, orderBy: { createdAt: "asc" }, select: { id: true } });
      const isClaim = row.scheduledFor.getTime() - row.createdAt.getTime() < 60_000;
      if (isClaim && rest.length > 0) {
        // Keep the draft's original schedule instead of the claim.
        const [keep, ...drop] = rest;
        await tx.scheduledShare.delete({ where: { id: row.id } });
        await tx.scheduledShare.update({ where: { id: keep.id }, data: { status: "failed", error: "This draft may already have gone out. Check your profile before posting it again." } });
        await tx.scheduledShare.deleteMany({ where: { id: { in: drop.map((r) => r.id) } } });
      } else {
        await tx.scheduledShare.update({ where: { id: row.id }, data: { status: "failed", error: lost } });
        await tx.scheduledShare.deleteMany({ where: others });
      }
    });
  }

  const due = await db.scheduledShare.findMany({
    // A draft's rows wait while the draft is going out; leave them out so they don't fill the batch.
    where: { status: "scheduled", scheduledFor: { lte: now }, OR: [{ draftId: null }, { draft: { scheduled: { none: { status: "posting" } } } }] },
    orderBy: { scheduledFor: "asc" },
    take: 50,
    include: { post: true, draft: { select: { title: true } }, user: { select: { email: true, name: true } } },
  });

  let posted = 0;
  let failed = 0;
  for (const item of due) {
    // A draft's row waits (stays "scheduled") while something else of that draft is going out.
    const claimed = await db.$transaction(async (tx) => {
      if (item.draftId && (await lockDraft(tx, item.draftId)) && (await draftPosting(tx, item.draftId))) return false;
      const { count } = await tx.scheduledShare.updateMany({ where: { id: item.id, status: "scheduled" }, data: { status: "posting" } });
      return count > 0;
    });
    if (!claimed) continue;

    // Never post for someone who has left the workspace, a post an admin pulled, or a deleted draft.
    const member = await db.member.findUnique({ where: { organizationId_userId: { organizationId: item.organizationId, userId: item.userId } } });
    const result = !member
      ? { ok: false as const, error: "You're no longer on this team." }
      : item.post?.archivedAt
        ? { ok: false as const, error: "An admin archived this post before it went out." }
        : !item.post && !item.draftId
          ? { ok: false as const, error: "You deleted the draft this post came from." }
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
      await db.scheduledShare.update({ where: { id: item.id }, data: { status: "posted", shareId: result.shareId, error: null } });
      continue;
    }
    failed++;
    await db.scheduledShare.update({ where: { id: item.id }, data: { status: "failed", error: result.error } });
    if (member) await notifyFailure(item.user, networks[item.network as Network].label, item.post?.title ?? item.draft?.title ?? "your own post", result.error);
  }
  return { due: due.length, posted, failed };
}

async function notifyFailure(user: { email: string; name: string }, label: string, title: string, error: string) {
  const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  try {
    await sendEmail({
      to: user.email,
      subject: `Your ${label} post didn't go out`,
      text: `Hi ${user.name.split(" ")[0]},\n\nYour scheduled ${label} post for "${title}" didn't go out:\n${error}\n\nYour text is saved. Fix it, reschedule it, or post it now from your week:\n${base}/plan\n`,
    });
  } catch (err) {
    console.error(err);
  }
}
