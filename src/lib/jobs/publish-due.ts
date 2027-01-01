import "server-only";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { networks, type Network } from "@/lib/networks";
import { publishShare } from "@/lib/publish";

// Publishes every scheduled share whose time has come. Run it every minute. Each row is claimed
// with a conditional update first, so two overlapping runs never post the same thing twice.
export async function publishDueShares(now = new Date()) {
  // A row stuck in "posting" means a run died mid-post. We can't tell whether the network got it,
  // so we fail it rather than risk a double post.
  await db.scheduledShare.updateMany({
    where: { status: "posting", updatedAt: { lt: new Date(now.getTime() - 15 * 60_000) } },
    data: { status: "failed", error: "goodfolk lost track of this post. Check your profile before posting it again." },
  });

  const due = await db.scheduledShare.findMany({
    where: { status: "scheduled", scheduledFor: { lte: now } },
    orderBy: { scheduledFor: "asc" },
    take: 50,
    include: { post: true, draft: { select: { title: true } }, user: { select: { email: true, name: true } } },
  });

  let posted = 0;
  let failed = 0;
  for (const item of due) {
    const { count } = await db.scheduledShare.updateMany({ where: { id: item.id, status: "scheduled" }, data: { status: "posting" } });
    if (count === 0) continue;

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
