import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { nudgeTeammates } from "@/lib/boost/nudges";
import { db } from "@/lib/db";
import { networks, PublishRejected, unconfirmed, type Network } from "@/lib/networks";

// Posting, scheduling, retrying and deleting a draft each lock its row first, in a short
// transaction, so they never interleave. Lock the Draft before touching its ScheduledShare rows,
// everywhere, so two of them can't deadlock. Returns false when the draft no longer exists.
export async function lockDraft(tx: Prisma.TransactionClient, draftId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Draft" WHERE id = ${draftId} FOR UPDATE`;
  return rows.length > 0;
}

// A post that may have gone out: fail its "posting" row with `error` and, for a draft, make it the
// draft's one failed row by deleting the draft's other waiting rows, so nothing of it posts again
// on its own and a retry posts it at most once. The cron's sweep applies the same rule. Returns
// how many of the draft's upcoming schedules it cleared, or null when the row was no longer
// posting (something else resolved it) and nothing changed.
export async function holdUncertain(id: string, draftId: string | null, error: string) {
  return db.$transaction(async (tx) => {
    if (draftId) await lockDraft(tx, draftId);
    const { count } = await tx.scheduledShare.updateMany({ where: { id, status: "posting" }, data: { status: "failed", error } });
    if (count === 0) return null;
    return draftId ? clearOthers(tx, draftId, id) : 0;
  });
}

// Tells the teammate how many upcoming schedules of the draft were cleared, if any.
export const clearedNote = (cleared: number | null | undefined) =>
  cleared ? ` We also cleared the ${cleared === 1 ? "schedule" : "schedules"} for this draft, so it can't go out twice.` : "";

// Deletes a draft's waiting rows other than `keep`, under its lock. Returns how many were upcoming
// schedules ("scheduled"), the ones worth telling the teammate about.
export async function clearOthers(tx: Prisma.TransactionClient, draftId: string, keep: string) {
  const others = { draftId, id: { not: keep } };
  const scheduled = await tx.scheduledShare.count({ where: { ...others, status: "scheduled" } });
  await tx.scheduledShare.deleteMany({ where: { ...others, status: { in: ["scheduled", "failed"] } } });
  return scheduled;
}

// A "posting" row means the draft is going out right now (the cron, a retry, or "Post now"), so
// nothing else of it may post or be scheduled until it's done.
export async function draftPosting(tx: Prisma.TransactionClient, draftId: string) {
  return (await tx.scheduledShare.count({ where: { draftId, status: "posting" } })) > 0;
}

// unknownOutcome: the publish request failed without the network rejecting it, so it may have posted.
export type PublishResult = { ok: true; url: string; shareId: string | null } | { ok: false; error: string; reconnect?: boolean; unknownOutcome?: boolean };

// Posts a teammate's text from their own connected account and records the share. Both "Post to"
// and scheduled posts go through here, for an admin's post or the teammate's own draft (post null).
// Callers check the post or draft belongs to the workspace and, for a draft, to the teammate.
export async function publishShare({
  organizationId,
  userId,
  post,
  draftId = null,
  network,
  text,
}: {
  organizationId: string;
  userId: string;
  post: { id: string; title: string; linkUrl: string | null } | null;
  draftId?: string | null;
  network: Network;
  text: string;
}): Promise<PublishResult> {
  const { label } = networks[network];
  const account = await db.account.findFirst({ where: { userId, providerId: network } });
  if (!account) return { ok: false, error: `Connect ${label} first.`, reconnect: true };

  let accessToken: string;
  try {
    // Refreshes X tokens when they're near expiry. LinkedIn self-serve apps get no refresh
    // token, so an expired LinkedIn token fails here and the teammate reconnects.
    ({ accessToken } = await auth.api.getAccessToken({ body: { accountId: account.id, userId } }));
  } catch {
    return { ok: false, error: `Your ${label} connection expired. Reconnect it to keep posting.`, reconnect: true };
  }

  let published: { id: string; url: string };
  try {
    published = await networks[network].publish(accessToken, account.accountId, {
      text: text.trim(),
      linkUrl: post?.linkUrl ?? null,
      title: post?.title ?? "",
    });
  } catch (err) {
    console.error(err);
    if (!(err instanceof PublishRejected)) {
      return { ok: false, error: unconfirmed(label), unknownOutcome: true };
    }
    return { ok: false, error: `${label} didn't accept the post. ${err.message.slice(0, 300)}` };
  }

  // The network has the post now, so from here on it's a success: reporting it as failed would
  // invite a retry and a double post. If the draft was deleted meanwhile, record it without one.
  const record = (draft: string | null) =>
    db.share.create({
      data: { organizationId, postId: post?.id ?? null, draftId: draft, userId, network, method: "api", externalUrl: published.url, externalId: published.id, text: text.trim() },
    });
  try {
    const share = await record(draftId).catch(async (err) => {
      if (draftId && !(await db.draft.findUnique({ where: { id: draftId }, select: { id: true } }))) return record(null);
      throw err;
    });
    // Teammate boost nudges colleagues to react and comment. It never throws, so posting can't fail here.
    await nudgeTeammates(share.id);
    return { ok: true, url: published.url, shareId: share.id };
  } catch (err) {
    console.error("Posted but couldn't record the share", published.url, err);
    return { ok: true, url: published.url, shareId: null };
  }
}
