// Search over library items, used by the Library page and by the chat in both modes. It ranks
// by where the question's words appear (title, then tags, then text), favors company items over
// saved posts on a tie, and reads hints like "launch" or "new feature" as a nudge toward launch
// notes ("talking points" or "messaging" toward talking points). No imports, so `node --test` runs this file directly.

export type LibraryKind = "saved_post" | "talking_point" | "launch_note";
export const libraryKinds: LibraryKind[] = ["talking_point", "launch_note", "saved_post"];
export const kindLabels: Record<LibraryKind, string> = { talking_point: "Talking point", launch_note: "Launch note", saved_post: "Saved post" };

export type Searchable = { kind: string; title: string; body: string; tags: string[]; authorName?: string | null; updatedAt: Date };

// Words that say what to do ("write me a post about") rather than what it's about.
const stopwords = new Set(
  "a an and are as at be but by can could do for from give help how i in into is it its me my of on or our please post posts say should so some something that the their them there this to tweet us we what when where which who why will with would write draft linkedin x twitter thread short long about you your make create tell any".split(" "),
);
const kindHints: [Set<string>, string][] = [
  [new Set(["launch", "launched", "launches", "release", "released", "feature", "features", "ship", "shipped", "announce", "announcement", "new", "update"]), "launch_note"],
  [new Set(["talking", "messaging", "message", "positioning", "pitch"]), "talking_point"],
];

// Lowercase words with simple plural and tense endings trimmed, so "launches" matches "launch".
export function stem(word: string) {
  if (word.length > 5 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 5 && /(ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

export function queryTerms(query: string) {
  return [...new Set(words(query).filter((w) => !stopwords.has(w)).map(stem))];
}

export type Ranked<T> = { item: T; score: number };

// Items that match the query, best first. An empty query matches nothing.
export function searchLibrary<T extends Searchable>(items: T[], query: string): Ranked<T>[] {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  const phrase = words(query).filter((w) => !stopwords.has(w)).join(" ");
  const hinted = new Set(kindHints.filter(([hints]) => words(query).some((w) => hints.has(w))).map(([, kind]) => kind));

  const ranked: Ranked<T>[] = [];
  for (const item of items) {
    const title = new Set(words(item.title).map(stem));
    const tags = new Set(item.tags.flatMap(words).map(stem));
    const body = new Set(words(`${item.body} ${item.authorName ?? ""}`).map(stem));
    let score = 0;
    let matched = 0;
    for (const t of terms) {
      const s = (title.has(t) ? 3 : 0) + (tags.has(t) ? 2 : 0) + (body.has(t) ? 1 : 0);
      if (s) matched++;
      score += s;
    }
    const hint = hinted.has(item.kind);
    if (score === 0 && !hint) continue;
    // Items that match every word beat items that match one word many times.
    if (terms.length > 1 && matched === terms.length) score += 2;
    if (phrase.includes(" ") && `${item.title} ${item.body}`.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").includes(phrase)) score += 3;
    if (hint) score += 1.5;
    if (score > 0 && item.kind !== "saved_post") score += 0.5;
    ranked.push({ item, score });
  }
  return ranked.sort((a, b) => b.score - a.score || b.item.updatedAt.getTime() - a.item.updatedAt.getTime());
}
