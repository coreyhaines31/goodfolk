// Publishing and composer links for each network. OAuth, token storage, and X token refresh are
// handled by Better Auth (see auth.ts); these functions only need a valid access token.

export type Network = "linkedin" | "twitter";

// The network refused the post, so it didn't go out. Any other error while publishing (a timeout,
// a lost response, a server error) leaves the outcome unknown.
export class PublishRejected extends Error {}

// What goodfolk says when it can't tell whether a post went out. The server stores these on the
// failed row, and the UI (isUnconfirmed) matches these exact strings to word it as unconfirmed,
// not failed, so change them only here.
export const lostTrack = "goodfolk lost track of this post. Check your profile before posting it again.";
const unconfirmedStart = "We couldn't confirm whether ";
export const unconfirmed = (label: string) => `${unconfirmedStart}${label} posted this. Check your profile before posting it again.`;
export const isUnconfirmed = (error: string | null) => error === lostTrack || Boolean(error?.startsWith(unconfirmedStart));

// A 4xx means the network refused the post. A 5xx or a 408 timeout can come after it took the
// post, so those leave the outcome unknown.
async function httpError(name: string, res: Response) {
  const message = `${name} returned ${res.status}: ${await res.text()}`;
  return res.status >= 400 && res.status < 500 && res.status !== 408 ? new PublishRejected(message) : new Error(message);
}

type Content = { text: string; linkUrl?: string | null; title: string };
type Published = { id: string; url: string };

export const networks = {
  linkedin: {
    label: "LinkedIn",
    // Self-serve "Share on LinkedIn" gives w_member_social. Tokens last 60 days with no refresh
    // token, so teammates reconnect after that. Reading posts back needs LinkedIn's reviewed
    // Community Management API, so goodfolk keeps the post URL it gets at publish time.
    async publish(accessToken: string, personId: string, { text, linkUrl, title }: Content): Promise<Published> {
      const body: Record<string, unknown> = {
        author: `urn:li:person:${personId}`,
        commentary: escapeLittleText(text),
        visibility: "PUBLIC",
        distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
        lifecycleState: "PUBLISHED",
        isReshareDisabledByAuthor: false,
      };
      // The API doesn't scrape link previews; an article attachment gives the post a link card.
      if (linkUrl) body.content = { article: { source: linkUrl, title } };

      const res = await fetch("https://api.linkedin.com/rest/posts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          "Linkedin-Version": "202611", // LinkedIn supports each monthly version for a year.
          "X-Restli-Protocol-Version": "2.0.0",
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw await httpError("LinkedIn", res);
      const id = res.headers.get("x-restli-id") ?? "";
      return { id, url: `https://www.linkedin.com/feed/update/${id}/` };
    },
    composerUrl({ text, linkUrl }: Pick<Content, "text" | "linkUrl">) {
      const full = linkUrl ? `${text}\n\n${linkUrl}` : text;
      return `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(full)}`;
    },
  },
  twitter: {
    label: "X",
    // Pay-per-use X API: $0.015 per post, $0.20 when the post contains a link (Dec 2026 rates).
    async publish(accessToken: string, _userId: string, { text, linkUrl }: Content): Promise<Published> {
      const res = await fetch("https://api.x.com/2/tweets", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ text: linkUrl ? `${text} ${linkUrl}` : text }),
      });
      if (!res.ok) throw await httpError("X", res);
      const { data } = (await res.json()) as { data: { id: string } };
      return { id: data.id, url: `https://x.com/i/status/${data.id}` };
    },
    composerUrl({ text, linkUrl }: Pick<Content, "text" | "linkUrl">) {
      const params = new URLSearchParams({ text });
      if (linkUrl) params.set("url", linkUrl);
      return `https://x.com/intent/post?${params}`;
    },
  },
} as const;

// LinkedIn's "little text format" treats these characters as markup. "#" stays unescaped so
// hashtags keep working.
function escapeLittleText(text: string) {
  return text.replace(/[\\|{}@[\]()<>*_~]/g, "\\$&");
}
