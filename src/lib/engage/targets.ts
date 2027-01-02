// Which engage targets to read, which post links are safe to store and open, and which posts come
// from accounts Discover watches. Only relative imports of import-free files, so `node --test`
// runs this file directly.

import { profileKey } from "../discover/niche.ts";

export const STALE_MS = 20 * 3_600_000;
export const MAX_LINKEDIN = 10;

type Readable = { network: string; fetchedAt: Date | null };

// The targets one read covers: X targets not read in the last 20 hours (one search covers about
// 20 handles), and up to 10 such LinkedIn targets (one paid call each), least recently read first.
// force covers every X target and the 10 least recently read LinkedIn ones, for "Read now".
// Targets whose network has no key are never read. A read is needed only when this isn't empty,
// so visits don't keep paying for targets that were just read.
export function targetsToRead<T extends Readable>(targets: T[], canRead: (network: string) => boolean, now: number, force = false) {
  const stale = (t: T) => force || !t.fetchedAt || now - t.fetchedAt.getTime() > STALE_MS;
  const due = (network: string) => (canRead(network) ? targets.filter((t) => t.network === network && stale(t)) : []);
  const linkedin = due("linkedin")
    .sort((a, b) => (a.fetchedAt?.getTime() ?? 0) - (b.fetchedAt?.getTime() ?? 0))
    .slice(0, MAX_LINKEDIN);
  return { x: due("twitter"), linkedin };
}

const domains: Record<string, string> = { linkedin: "linkedin.com", twitter: "x.com" };

// A post link goodfolk stores and opens: https, on the post's own network's domain or a subdomain
// of it, with no credentials. Anything else returns null.
export function safePostUrl(url: string, network: string): string | null {
  const domain = domains[network];
  if (!domain) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    const onDomain = host === domain || host.endsWith(`.${domain}`);
    return u.protocol === "https:" && onDomain && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

// Whether a post's author is one of Discover's watched accounts: X handles ignore case and the @;
// LinkedIn profiles match with or without www or a trailing slash.
export function watchedMatcher(watched: { x: string[]; linkedin: string[] }) {
  const x = new Set(watched.x.map((h) => h.toLowerCase()));
  const linkedin = new Set(watched.linkedin.map(profileKey));
  return (network: string, handle: string | null, authorUrl: string | null) =>
    network === "twitter" ? Boolean(handle && x.has(handle.replace(/^@/, "").toLowerCase())) : Boolean(network === "linkedin" && authorUrl && linkedin.has(profileKey(authorUrl)));
}

export type XPage<P> = { posts: P[]; next?: string };
export type XSearch<P> = (handles: string[], next: string | undefined) => Promise<XPage<P>>;

// Reads every handle's recent X posts, one search per group of handles. A group pages through up
// to maxPages; if it still has more, it splits in half and each half is read again, down to single
// handles, whose newest maxPages pages are plenty. Pages stop at totalPages per read, to bound the
// bill; handles it doesn't reach come back uncovered and stay due. A handle is covered only when
// its group's results were read to the end (or it's alone), so marking it read is honest.
export async function readXHandles<P>(groups: string[][], search: XSearch<P>, { maxPages = 5, totalPages = 20 } = {}) {
  const posts: P[] = [];
  const covered: string[] = [];
  const uncovered: string[] = [];
  const failed: { handles: string[]; error: string }[] = [];
  const queue = groups.filter((g) => g.length > 0);
  let pages = 0;
  while (queue.length) {
    const group = queue.shift()!;
    if (pages >= totalPages) {
      uncovered.push(...group);
      continue;
    }
    let next: string | undefined;
    let read = 0;
    try {
      do {
        const page = await search(group, next);
        pages++;
        read++;
        posts.push(...page.posts);
        next = page.next;
      } while (next && read < maxPages && pages < totalPages);
    } catch (err) {
      failed.push({ handles: group, error: (err as Error).message });
      continue;
    }
    if (!next || (group.length === 1 && read === maxPages)) covered.push(...group);
    else if (group.length > 1 && read === maxPages) queue.unshift(group.slice(0, Math.ceil(group.length / 2)), group.slice(Math.ceil(group.length / 2)));
    // Stopped by totalPages partway through: read again next time.
    else uncovered.push(...group);
  }
  return { posts, covered, uncovered, failed };
}
