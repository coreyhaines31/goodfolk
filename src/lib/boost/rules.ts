// Teammate boost rules: who gets nudged when someone posts, whether a nudge's email goes out, and
// the comment draft a teammate starts from. goodfolk only drafts text and links to the post; the
// teammate reacts and comments themselves. No imports, so `node --test` runs this file directly
// and client components can use the drafts.

export type Net = "linkedin" | "twitter";

// The first hour decides how far a post travels, so emails only go out inside it.
export const EMAIL_WINDOW_MS = 60 * 60_000;
// At most this many boost emails per person in any 24 hours, across workspaces.
export const MAX_EMAILS_PER_DAY = 3;
// And at most one per colleague per hour, so posting the same thing on LinkedIn and X sends one.
export const SAME_AUTHOR_GAP_MS = 60 * 60_000;

// The teammates to nudge about one share: everyone on the team except the author, people who
// turned boost nudges off, and anyone already nudged about this share. Each person once.
export function boostRecipients({
  authorId,
  memberIds,
  nudgesOff,
  alreadyNudged,
}: {
  authorId: string;
  memberIds: string[];
  nudgesOff: Set<string>;
  alreadyNudged: Set<string>;
}) {
  return [...new Set(memberIds)].filter((id) => id !== authorId && !nudgesOff.has(id) && !alreadyNudged.has(id));
}

export type EmailSkip = "off" | "left" | "handled" | "opted_out" | "too_late" | "capped";

// Whether a nudge may still be emailed given the switch, the team, its status and the person's
// choices, or why not. Checked at the claim, and again under the recipient's lock right before the
// email goes out.
export function stillAllowed({ boostOn, onTeam, status, emailsOn, nudgesOn }: { boostOn: boolean; onTeam: boolean; status: string; emailsOn: boolean; nudgesOn: boolean }) {
  if (!boostOn) return "off";
  if (!onTeam) return "left";
  if (status !== "new") return "handled";
  if (!emailsOn || !nudgesOn) return "opted_out";
  return "send";
}

// Whether one nudge's email goes out now, or why not. The reason is stored on the nudge.
export function emailDecision({
  now,
  createdAt,
  boostOn,
  onTeam,
  status,
  emailsOn,
  nudgesOn,
  sentLastDay,
  sentSameAuthorRecently,
}: {
  now: Date;
  createdAt: Date;
  boostOn: boolean;
  onTeam: boolean;
  status: string;
  emailsOn: boolean;
  nudgesOn: boolean;
  // Boost emails this person got in the last 24 hours, and whether one was about the same colleague
  // within SAME_AUTHOR_GAP_MS.
  sentLastDay: number;
  sentSameAuthorRecently: boolean;
}): "send" | EmailSkip {
  const allowed = stillAllowed({ boostOn, onTeam, status, emailsOn, nudgesOn });
  if (allowed !== "send") return allowed;
  if (!inFirstHour(createdAt, now)) return "too_late";
  if (sentLastDay >= MAX_EMAILS_PER_DAY || sentSameAuthorRecently) return "capped";
  return "send";
}

// The app's public base URL for links in emails, or null when it's missing, not http(s), or points
// at this machine or a private network (localhost, 127.0.0.1, 10.x, a .local name and so on): a
// link there would only work on the server.
export function publicAppUrl(raw: string | undefined) {
  if (!raw?.trim()) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const local =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    (!host.includes(".") && !host.includes(":")) ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host === "::1" ||
    (/^f[cd]/.test(host) && host.includes(":"));
  if (!/^https?:$/.test(url.protocol) || local) return null;
  return url.origin + url.pathname.replace(/\/$/, "");
}

// "Hi Ana," from a full name, or just "Hi," when there's no name to use.
export function greeting(name: string | null | undefined) {
  const first = name?.trim().split(/\s+/)[0];
  return first ? `Hi ${first},` : "Hi,";
}

// Whether a nudge is still inside its post's first hour, when emails may go out.
export function inFirstHour(createdAt: Date, now: Date) {
  return now.getTime() - createdAt.getTime() <= EMAIL_WINDOW_MS;
}

// How long the boost job may let a PostShiba request run, in ms, so the request is always stopped
// `safetyMs` before the transaction holding the recipient's lock can time out and release it.
// Capped at `sendTimeoutMs`; 0 when less than `minMs` is left, and then it doesn't send at all.
export function sendBudgetMs({ txStartedAt, now, txTimeoutMs, safetyMs, sendTimeoutMs, minMs }: { txStartedAt: number; now: number; txTimeoutMs: number; safetyMs: number; sendTimeoutMs: number; minMs: number }) {
  const left = txStartedAt + txTimeoutMs - safetyMs - now;
  return left < minMs ? 0 : Math.min(sendTimeoutMs, left);
}

// Minutes left in the post's first hour, or 0 once it's over.
export function firstHourLeft(postedAt: Date, now: Date) {
  return Math.max(0, Math.ceil((EMAIL_WINDOW_MS - (now.getTime() - postedAt.getTime())) / 60_000));
}

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const clip = (s: string, n: number) => {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length <= n ? flat : `${flat.slice(0, n).replace(/\s+\S*$/, "")}…`;
};

// A short line from the post to react to: its first sentence, without links, mentions or hashtags.
export function quoteFrom(text: string | null) {
  if (!text) return null;
  const plain = text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[#@]\w+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const first = plain.split(/(?<=[.!?])\s/)[0]?.replace(/[.!?:,;]+$/, "") ?? "";
  return first.length >= 12 ? clip(first, 70) : null;
}

type Template = (first: string, quote: string | null) => string | null;

// Starting points, never finished comments: each leaves [brackets] for the teammate's own words, so
// no two teammates post the same line and nobody posts a generic "Great post!".
const templates: Template[] = [
  (first, quote) => (quote ? `"${quote}" is so true, ${first}. [What it reminded you of from your own work.]` : null),
  (first) => `Thanks for putting this into words, ${first}. [One thing you'd add from your side.]`,
  (first, quote) => (quote ? `This part stuck with me: "${quote}". [Your question for ${first} about it?]` : null),
  (first) => `Agree with this, ${first}. [A moment you've seen that backs it up.]`,
  (first, quote) => (quote ? `${first}, "${quote}" matches what I've seen. [Your example.]` : null),
  (first) => `Good one, ${first}. [The part that landed for you, and why.]`,
];

// A comment draft for one teammate on one post. `seed` (the teammate and share) picks a different
// starting template per teammate; `round` moves to the next one when they ask for another.
export function commentDraft({ authorName, text, network, seed, round = 0 }: { authorName: string; text: string | null; network: Net; seed: string; round?: number }) {
  const first = authorName.trim().split(/\s+/)[0] || "there";
  const quote = quoteFrom(text);
  const usable = templates.map((t) => t(first, quote)).filter((s): s is string => !!s);
  const draft = usable[(hash(seed) + round) % usable.length];
  // X replies are 280 characters; drop the quote if a long name pushes past it.
  return network === "twitter" && [...draft].length > 280 ? usable.find((d) => !d.includes('"')) ?? draft.slice(0, 280) : draft;
}

// How many different drafts commentDraft cycles through for this post.
export const draftCount = (text: string | null) => (quoteFrom(text) ? templates.length : templates.filter((t) => t("x", null)).length);
