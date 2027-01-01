import "server-only";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { networks, type Network } from "@/lib/networks";

export type PublishResult = { ok: true; url: string; shareId: string | null } | { ok: false; error: string; reconnect?: boolean };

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
    return { ok: false, error: `${label} didn't accept the post. ${(err as Error).message.slice(0, 300)}` };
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
    return { ok: true, url: published.url, shareId: share.id };
  } catch (err) {
    console.error("Posted but couldn't record the share", published.url, err);
    return { ok: true, url: published.url, shareId: null };
  }
}
