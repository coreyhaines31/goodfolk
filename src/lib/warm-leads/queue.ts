// Which posts the warm-leads job reads this run, and how a source says "stop for now". No
// imports, so `node --test` runs it.

export type Candidate = { id: string; organizationId: string; createdAt: Date; syncedAt: Date | null };

// Posts never read come first, then the ones read longest ago (newest post first on a tie), so no
// post starves behind newer ones. Workspaces take turns, so one busy workspace can't use up a
// run's whole budget.
export function pickShares<T extends Candidate>(candidates: T[], max: number): T[] {
  const stale = (c: Candidate) => c.syncedAt?.getTime() ?? -Infinity;
  const queues = new Map<string, T[]>();
  for (const c of candidates) queues.set(c.organizationId, [...(queues.get(c.organizationId) ?? []), c]);
  const lists = [...queues.values()].map((q) => q.sort((a, b) => stale(a) - stale(b) || b.createdAt.getTime() - a.createdAt.getTime()));
  // Each round takes every workspace's most overdue post, most overdue workspace first.
  lists.sort((a, b) => stale(a[0]) - stale(b[0]) || b[0].createdAt.getTime() - a[0].createdAt.getTime());
  const picked: T[] = [];
  for (let round = 0; picked.length < max; round++) {
    const turn = lists.filter((l) => l.length > round).map((l) => l[round]);
    if (turn.length === 0) break;
    picked.push(...turn.slice(0, max - picked.length));
  }
  return picked;
}

// A source hit its rate limit. The job stops reading that source for this run and leaves the post
// unread, so the next run retries it.
export class RateLimited extends Error {}
