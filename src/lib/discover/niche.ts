// Reading the workspace's niche settings. No imports, so `node --test` runs this file directly.

// The topic a post belongs to: the first niche topic or keyword its text mentions.
export function matchTopic(text: string, terms: string[]) {
  const lower = text.toLowerCase();
  return terms.find((t) => t.trim() && lower.includes(t.trim().toLowerCase())) ?? null;
}

// Watched accounts are one per line: "@handle" or an x.com link for X, a linkedin.com link for LinkedIn.
export function watchedAccounts(accounts: string[]) {
  const x: string[] = [];
  const linkedin: string[] = [];
  for (const raw of accounts) {
    const a = raw.trim();
    const li = a.match(/^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(in|company)\/([^/?#]+)/i);
    if (li) {
      linkedin.push(`https://www.linkedin.com/${li[1].toLowerCase()}/${li[2]}`);
      continue;
    }
    const handle = a.match(/^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})/i)?.[1] ?? a.match(/^@?([A-Za-z0-9_]{1,15})$/)?.[1];
    if (handle) x.push(handle);
  }
  return { x, linkedin };
}

// A LinkedIn profile or company link without its host, so linkedin.com/in/x and
// https://www.linkedin.com/in/x/ match: "/in/x".
export const profileKey = (url: string) => url.replace(/^https?:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com/i, "").replace(/\/$/, "").toLowerCase();
