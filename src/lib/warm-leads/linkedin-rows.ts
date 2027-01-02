// Reads a person out of a Treg LinkedIn comment or reaction row. Treg passes each data provider's
// own row shape through, so, like readPostRow in treg.ts, we look for fields by name anywhere in
// the row, preferring ones under an author/actor/reactor object. No imports, so `node --test`
// runs it.

export type LinkedInEngager = {
  key: string;
  name: string;
  url: string | null;
  headline: string | null;
  text: string | null;
  at: Date | null;
};

type Leaf = { path: string[]; key: string; value: unknown };

const PERSON = /^(author|actor|reactor|commenter|user|profile|owner|member|person)$/i;

// "/in/jane-doe" from any linkedin.com profile or company URL, so one person has one key.
export function profilePath(url: string): string | null {
  const match = url.match(/linkedin\.com(\/(?:in|company|school)\/[^/?#]+)/i);
  return match ? decodeURIComponent(match[1]).toLowerCase() : null;
}

export function readEngagerRow(row: unknown): LinkedInEngager | null {
  const leaves: Leaf[] = [];
  const walk = (value: unknown, path: string[]) => {
    if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, [...path, k]);
    } else leaves.push({ path, key: path[path.length - 1] ?? "", value });
  };
  walk(row, []);
  const underPerson = (l: Leaf) => l.path.slice(0, -1).some((p) => PERSON.test(p));
  // Fields under a person object first, then top-level ones.
  const find = (pattern: RegExp, accept: (v: unknown) => boolean = (v) => typeof v === "string" && v.trim() !== "") => {
    const hits = leaves.filter((l) => pattern.test(l.key) && accept(l.value));
    return (hits.find(underPerson) ?? hits[0])?.value;
  };

  const urls = leaves.filter((l) => typeof l.value === "string" && profilePath(l.value as string));
  const url = ((urls.find(underPerson) ?? urls[0])?.value as string | undefined) ?? null;
  const first = find(/^first_?name$/i) as string | undefined;
  const last = find(/^last_?name$/i) as string | undefined;
  const name = ((find(/^(full_?name|name|author_?name|actor_?name|reactor_?name|display_?name)$/i) as string | undefined) ?? [first, last].filter(Boolean).join(" ")).trim();
  const urn = find(/^(urn|profile_?urn|author_?urn|actor_?urn|entity_?urn|public_?identifier|profile_?id)$/i) as string | undefined;
  const path = url ? profilePath(url) : null;
  const key = path ?? (urn ? urn.trim().toLowerCase() : null);
  // Without a name and a stable key, the row can't be told apart from anyone else.
  if (!name || !key) return null;

  const headline = find(/^(headline|occupation|position|job_?title|tagline|sub_?title)$/i) as string | undefined;
  // Comment text sits at the top of a comment row, not under the commenter.
  const textLeaf = leaves.find((l) => !underPerson(l) && /^(text|comment|comment_?text|commentary|content|message)$/i.test(l.key) && typeof l.value === "string" && l.value.trim());
  const rawAt = leaves.find((l) => !underPerson(l) && /^(created_?at|posted_?at|commented_?at|reacted_?at|published_?at|date|time|timestamp)$/i.test(l.key))?.value;
  const at = typeof rawAt === "number" ? new Date(rawAt < 1e12 ? rawAt * 1000 : rawAt) : typeof rawAt === "string" ? new Date(rawAt) : null;

  return {
    key,
    name,
    url: url && url.startsWith("https://") ? url : path ? `https://www.linkedin.com${path}` : null,
    headline: headline?.trim() || null,
    text: (textLeaf?.value as string | undefined)?.trim() ?? null,
    at: at && !Number.isNaN(at.getTime()) ? at : null,
  };
}
