// The built-in comment drafter: a starting comment for one post, with no AI. It reads the post's
// shape (a question, a list, a number, a strong take, or a story), quotes a line from it so the
// comment is clearly about this post, and leaves [brackets] where the person's own answer or
// example goes, because it can't know their experiences. Deterministic per seed. Only relative
// imports of import-free files, so `node --test` runs this file directly.

import { hash, mentionsAvoided } from "../ideas/builtin.ts";

export type Net = "linkedin" | "twitter";
export type CommentVoice = { role: string | null; focus: string | null };
export type CommentPost = { network: Net; text: string };
export type PostShape = "question" | "list" | "number" | "take" | "story";

export const LINKEDIN_MAX = 500;
export const X_MAX = 240;
// The longest comment a person can save.
export const COMMENT_MAX = 3000;

const listLine = /^\s*(?:[-•→*]|\d{1,2}[.)])\s+(.+)$/;
// A figure worth reacting to: a percentage, a multiple, thousands, or money.
const stat = /\$\d[\d,.]*[kmb]?|\b\d[\d,.]*\s*(?:%|x\b|k\b|m\b|percent\b)/i;

export function postShape(text: string): PostShape {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const last = lines.at(-1) ?? "";
  // Only a post that ends on a question asks one; a question quoted mid-story doesn't.
  if (/\?["'”)\s\p{Extended_Pictographic}]*$/u.test(last)) return "question";
  if (lines.filter((l) => listLine.test(l)).length >= 2) return "list";
  if (/\b(hot take|unpopular opinion|overrated|underrated|myth|stop \w+ing|is dead)\b/i.test(text)) return "take";
  if (stat.test(text)) return "number";
  return "story";
}

// Post text made safe to quote: no links, hashtags, mentions, emoji or em dashes.
const tidy = (s: string) =>
  s
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[#@]\w+/g, "")
    .replace(/\p{Extended_Pictographic}|️/gu, "")
    .replace(/\s*[—–]\s*/g, ", ")
    // Quotes inside a quote become single quotes.
    .replace(/["“”]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n).replace(/[\s,;:]+\S*$/, "")}…`);

// The post's first full sentence, short enough to quote.
export function quoteFrom(text: string, max = 80) {
  const line = text.split("\n").map(tidy).find(Boolean) ?? "";
  const first = line.split(/(?<=[.!?])\s/)[0];
  return clip(first.replace(/[.!?:]+$/, ""), max);
}

const listItem = (text: string) => {
  const items = text.split("\n").map((l) => l.match(listLine)?.[1]).filter(Boolean) as string[];
  return clip(tidy(items[0] ?? ""), 60).replace(/[.!?:]+$/, "");
};

// The figure with the word after it ("40k followers"), to open the comment with.
const numberFrom = (text: string) => tidy(text).match(new RegExp(`(?:${stat.source})(?:\\s+[a-z]+)?`, "i"))?.[0].trim() ?? "That number";

// "Account Executive" reads "an account executive"; acronyms like VP stay.
const aRole = (role: string) => {
  const w = role.trim().split(/\s+/).map((x) => (/^[A-Z]{2,}$/.test(x) ? x : x.toLowerCase())).join(" ");
  return `${/^[aeiou]/i.test(w) && !/^[A-Z]{2}/.test(w) ? "an" : "a"} ${w}`;
};
const lowerFirst = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s.replace(/^\w/, (c) => c.toLowerCase()));
const cap = (s: string) => s.replace(/^\w/, (c) => c.toUpperCase());

// asRole opens a sentence ("As an account executive", or "In my work"); roleTail follows
// "from your work" (" as an account executive", or nothing).
type Vars = { quote: string; item: string; number: string; asRole: string; roleTail: string };

const linkedin: Record<PostShape, ((v: Vars) => string)[]> = {
  question: [
    (v) => `My honest answer: [your answer in one line]. ${cap(v.asRole)}, what I see most is [one specific thing from your work].`,
    () => `For me it comes down to [your answer], mostly because [one reason from your work]. Curious how others see it.`,
  ],
  list: [
    (v) => `"${v.item}" is the one I'd underline. I'd add one more: [your addition, from your work${v.roleTail}].`,
    (v) => `Saving this. "${v.item}" especially, because [why it matters in your work, in one sentence].`,
  ],
  number: [
    (v) => `${cap(v.number)} is the part that stuck with me. [What you've seen in your own work, with one detail.] Curious what's behind it.`,
    (v) => `${cap(v.number)} lines up with [something you've seen in your work${v.roleTail}]. [One sentence on why it happens.]`,
  ],
  take: [
    (v) => `Where I land on this: [agree or push back, in one line]. ${cap(v.asRole)}, [one example that shows it].`,
    (v) => `"${v.quote}" will get people talking. My take: [your view], because [one reason from your work].`,
  ],
  story: [
    (v) => `"${v.quote}" is the line that stuck with me. [What it made you think of, from your own work${v.roleTail}.]`,
    (v) => `This lines up with [something you've seen in your work${v.roleTail}]. The part about "${v.quote}" is the one I'd share with my team.`,
  ],
};

const x: Record<PostShape, ((v: Vars) => string)[]> = {
  question: [(v) => `[Your answer in one line]. ${cap(v.asRole)}, [one reason].`],
  list: [(v) => `"${v.item}" is the one I'd underline. [Why, in one line.]`],
  number: [(v) => `${cap(v.number)} stuck with me. [What you've seen, in one line.]`],
  take: [(v) => `[Agree or push back]: [one line from your work${v.roleTail}].`],
  story: [(v) => `"${v.quote}" [Your reaction, in one line.]`],
};

// A starting comment for the person to edit. seed picks among templates, so teammates with the
// same post get different openings.
export function draftComment(voice: CommentVoice, post: CommentPost, seed: string) {
  const shape = postShape(post.text);
  const v: Vars = {
    quote: quoteFrom(post.text, post.network === "twitter" ? 70 : 90),
    item: listItem(post.text),
    number: numberFrom(post.text),
    asRole: voice.role?.trim() ? `as ${aRole(voice.role)}` : "in my work",
    roleTail: voice.role?.trim() ? ` as ${aRole(voice.role)}` : "",
  };
  const options = (post.network === "twitter" ? x : linkedin)[shape];
  const text = options[hash(seed) % options.length](v);
  const max = post.network === "twitter" ? X_MAX : LINKEDIN_MAX;
  // When the post fits one of the person's pillars, point the last placeholder at it.
  const focused = voice.focus ? text.replace(/(\.?)\](?![\s\S]*\[)/, `, through ${lowerFirst(clip(tidy(voice.focus), 50))}]$1`) : text;
  if (focused.length <= max) return focused;
  return text.length <= max ? text : `[Your reaction to this post, in one line, from your work${v.roleTail}.]`;
}

// A model's comment is used only if it fits the network, has no links or hashtags (comments with
// them read as spam and can get flagged), and stays off the topics to avoid. Em dashes become
// commas. Returns the cleaned comment, or null to fall back to the built-in drafter.
export function usableDraft(text: string, network: Net, avoid: string[]) {
  const clean = text.replace(/\s*[—–]\s*/g, ", ").trim();
  if (!clean || clean.length > (network === "twitter" ? 280 : LINKEDIN_MAX + 250)) return null;
  const link = /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|io|co|ai|net|org|dev|app|ly)\b(?:\/|\s|$)/i;
  const hashtag = /(?:^|\s)#[\p{L}\d_]+/u;
  if (link.test(clean) || hashtag.test(clean) || mentionsAvoided(clean, avoid)) return null;
  return clean;
}
