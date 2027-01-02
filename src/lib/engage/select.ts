// Picks each person's daily engagement list from the workspace's candidate posts: Discover's
// niche feed plus recent posts from the target accounts and prospects admins added. Only
// relative imports of import-free files, so `node --test` runs this file directly.

import { stem } from "../library/search.ts";

export type Reason = "prospect" | "target" | "watched" | "niche";

export type Candidate = {
  // "network:externalId", the same post whichever source found it.
  key: string;
  network: "linkedin" | "twitter";
  authorKey: string;
  authorName: string;
  text: string;
  topic: string | null;
  postedAt: Date;
  reason: Reason;
  // Discover's multiple of the author's usual; null for target posts, which aren't scored.
  breakout: number | null;
};

// A named group of words from the person's content pillars and interests.
export type Interest = { label: string; words: string[] };

export type SelectOptions = {
  now: Date;
  // The list's day (see engageDay) and the person, so ties break differently per person and day.
  day: string;
  userId: string;
  interests: Interest[];
  // Posts the person already marked done or skipped: never shown again.
  acted: Set<string>;
  // Posts Discover hides from this person (hidden by an admin, or dismissed by them), and authors
  // admins hid, whichever source found the post.
  blocked: Set<string>;
  hiddenAuthors: Set<string>;
  // Posts on an earlier list they left open: shown again only after fresh ones.
  shownBefore: Set<string>;
  // How many teammates already have each post on today's list.
  teammatePicks: Map<string, number>;
  avoidTopics: string[];
  limit?: number;
};

export type Pick = Candidate & { score: number; why: string[] };

export const DAILY_LIMIT = 8;
export const DAILY_MIN = 5;
// Older posts have had their conversation; a comment there reaches few people.
export const MAX_AGE_DAYS = 7;
export const MAX_PER_AUTHOR = 2;
// The list rolls over at 10:00 UTC (2am Pacific, 5am Eastern, 11am in Paris), when the daily job
// runs, so US teams get a new list before their morning.
export const DAY_STARTS_UTC_HOUR = 10;

const reasonWeight: Record<Reason, number> = { prospect: 4, target: 3, watched: 2, niche: 0 };
const reasonLabel: Record<Reason, string | null> = { prospect: "Prospect", target: "Target account", watched: "Account you follow", niche: null };

// The list day for a moment, as YYYY-MM-DD.
export function engageDay(now: Date) {
  return new Date(now.getTime() - DAY_STARTS_UTC_HOUR * 3_600_000).toISOString().slice(0, 10);
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const stopwords = new Set(
  // Plus words every post in this app's world uses, which say nothing about fit.
  "a an and are as at be but by for from how i in into is it its my of on or our the their this to we what when why with your you lessons lesson things thing work life advice tips own post posts posting linkedin twitter people team day week year today time".split(" "),
);

export const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !stopwords.has(w))
    .map(stem);

// Each pillar (its name and description) and each interest becomes one group of words.
export function interestsFrom(pillars: { name: string; description: string | null }[], interests: string[]): Interest[] {
  return [
    ...pillars.map((p) => ({ label: p.name, words: [...new Set(words(`${p.name} ${p.description ?? ""}`))] })),
    ...interests.map((i) => ({ label: i, words: [...new Set(words(i))] })),
  ].filter((g) => g.words.length > 0);
}

// The interest a post fits best, and how many of its words the post uses.
function bestInterest(post: Candidate, interests: Interest[]) {
  const text = new Set(words(`${post.topic ?? ""} ${post.text}`));
  let best: { label: string; hits: number } | null = null;
  for (const g of interests) {
    const hits = g.words.filter((w) => text.has(w)).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { label: g.label, hits };
  }
  return best;
}

const mentions = (text: string, terms: string[]) => {
  const lower = text.toLowerCase();
  return terms.some((t) => t.trim() && lower.includes(t.trim().toLowerCase()));
};

// Scores every eligible post, then picks the best ones with at most two per author. Fresh posts
// beat posts the person saw before. Each teammate already given a post costs it points, so the
// team spreads out instead of piling onto one post, which networks read as an engagement pod.
export function selectDaily(candidates: Candidate[], o: SelectOptions): Pick[] {
  const limit = o.limit ?? DAILY_LIMIT;
  const byKey = new Map<string, Candidate>();
  for (const c of candidates) {
    const existing = byKey.get(c.key);
    // The same post from two sources keeps the stronger reason.
    if (!existing || reasonWeight[c.reason] > reasonWeight[existing.reason]) byKey.set(c.key, { ...c, breakout: c.breakout ?? existing?.breakout ?? null });
  }

  const scored: Pick[] = [];
  for (const c of byKey.values()) {
    const ageHours = Math.max(0, (o.now.getTime() - c.postedAt.getTime()) / 3_600_000);
    if (ageHours > MAX_AGE_DAYS * 24 || o.acted.has(c.key) || o.blocked.has(c.key) || o.hiddenAuthors.has(c.authorKey) || mentions(c.text, o.avoidTopics)) continue;
    const why: string[] = [];
    const label = reasonLabel[c.reason];
    if (label) why.push(label);
    const fit = bestInterest(c, o.interests);
    if (fit) why.push(`Fits ${fit.label}`);
    if (c.breakout && c.breakout >= 1.5) why.push(`${c.breakout >= 10 ? Math.round(c.breakout) : c.breakout.toFixed(1)}x their usual`);
    const teammates = o.teammatePicks.get(c.key) ?? 0;
    const score =
      3 * Math.exp(-ageHours / 48) +
      reasonWeight[c.reason] +
      1.5 * Math.min(fit?.hits ?? 0, 3) +
      Math.min(Math.log2(Math.max(c.breakout ?? 1, 1)), 2) -
      2.5 * teammates +
      (hash(`${o.userId}|${o.day}|${c.key}`) / 2 ** 32) * 0.5;
    scored.push({ ...c, score, why });
  }
  const repeat = (p: Pick) => Number(o.shownBefore.has(p.key));
  scored.sort((a, b) => repeat(a) - repeat(b) || b.score - a.score);

  const perAuthor = new Map<string, number>();
  const picks: Pick[] = [];
  for (const p of scored) {
    const n = perAuthor.get(p.authorKey) ?? 0;
    if (n >= MAX_PER_AUTHOR) continue;
    perAuthor.set(p.authorKey, n + 1);
    picks.push(p);
    if (picks.length === limit) break;
  }
  return picks;
}
