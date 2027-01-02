// Reads a person out of a Treg LinkedIn comment or reaction row. Treg passes each data provider's
// own row shape through, so, like readPostRow in treg.ts, we look for fields by name anywhere in
// the row, preferring ones under an author/actor/reactor object. No imports, so `node --test`
// runs it.

export type LinkedInEngager = {
  key: string;
  // The comment's own ID, when the row has one.
  id: string | null;
  name: string;
  url: string | null;
  headline: string | null;
  text: string | null;
  at: Date | null;
};

type Leaf = { path: string[]; key: string; value: unknown };

const PERSON = /^(author|actor|reactor|commenter|user|profile|owner|member|person)$/i;
const PERSON_URN = /^urn:li:(person|member|fsd_profile|fs_miniprofile|company|organization|fsd_company):/i;

// A LinkedIn profile or company page: its key ("/in/jane-doe", decoded and lowercased, so one
// person has one key) and a clean link to it. Only real linkedin.com hosts count, so a URL that
// merely mentions linkedin.com (in a query string, or as part of another domain) doesn't.
export function linkedinProfile(value: string): { key: string; url: string } | null {
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!["http:", "https:"].includes(url.protocol) || (host !== "linkedin.com" && !host.endsWith(".linkedin.com"))) return null;
  const match = url.pathname.match(/^\/(in|company|school)\/([^/]+)/i);
  if (!match) return null;
  const [, kind, slug] = match;
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    // A malformed % sequence: keep the raw slug rather than drop the person.
  }
  return { key: `/${kind}/${decoded}`.toLowerCase(), url: `https://www.linkedin.com/${kind.toLowerCase()}/${slug}` };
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

  const urls = leaves.filter((l) => typeof l.value === "string" && linkedinProfile(l.value as string));
  const rawUrl = (urls.find(underPerson) ?? urls[0])?.value as string | undefined;
  const profile = rawUrl ? linkedinProfile(rawUrl) : null;
  const first = find(/^first_?name$/i) as string | undefined;
  const last = find(/^last_?name$/i) as string | undefined;
  const name = ((find(/^(full_?name|name|author_?name|actor_?name|reactor_?name|display_?name)$/i) as string | undefined) ?? [first, last].filter(Boolean).join(" ")).trim();
  // Without a profile link, a person or company URN, or a vanity name, still identifies them. Other
  // URNs (the comment's own, the post's) would make every row a different "person".
  const urn = find(/urn$/i, (v) => typeof v === "string" && PERSON_URN.test(v.trim())) as string | undefined;
  const vanity = find(/^public_?identifier$/i) as string | undefined;
  const key = profile?.key ?? (urn ? urn.trim().toLowerCase() : vanity ? `/in/${vanity.trim().toLowerCase()}` : null);
  // Without a name and a stable key, the row can't be told apart from anyone else.
  if (!name || !key) return null;

  const headline = find(/^(headline|occupation|position|job_?title|tagline|sub_?title)$/i) as string | undefined;
  // Comment text sits at the top of a comment row, not under the commenter.
  const textLeaf = leaves.find((l) => !underPerson(l) && /^(text|comment|comment_?text|commentary|content|message)$/i.test(l.key) && typeof l.value === "string" && l.value.trim());
  const rawAt = leaves.find((l) => !underPerson(l) && /^(created_?at|posted_?at|commented_?at|reacted_?at|published_?at|date|time|timestamp)$/i.test(l.key))?.value;
  const at = typeof rawAt === "number" ? new Date(rawAt < 1e12 ? rawAt * 1000 : rawAt) : typeof rawAt === "string" ? new Date(rawAt) : null;

  // The comment's own ID: a top-level comment URN or ID (not the commenter's).
  const idLeaf =
    leaves.find((l) => !underPerson(l) && typeof l.value === "string" && /^urn:li:(comment|fsd_comment):/i.test(l.value)) ??
    leaves.find((l) => !underPerson(l) && /^(comment_?urn|comment_?id|id)$/i.test(l.key) && (typeof l.value === "string" || typeof l.value === "number") && String(l.value).trim());

  return {
    key,
    id: idLeaf ? String(idLeaf.value).trim() : null,
    name,
    url: profile?.url ?? null,
    headline: headline?.trim() || null,
    text: (textLeaf?.value as string | undefined)?.trim() ?? null,
    at: at && !Number.isNaN(at.getTime()) ? at : null,
  };
}
