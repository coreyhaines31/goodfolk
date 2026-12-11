// LinkedIn: self-serve "Share on LinkedIn" + "Sign In with LinkedIn using OpenID Connect" products.
// Posting as a member needs no LinkedIn review. Reading posts back or member analytics needs the
// vetted Community Management API, so goodfolk stores the post URL it gets at publish time.
// Access tokens last 60 days and self-serve apps get no refresh token: members reconnect after that.

const API_VERSION = '202611' // LinkedIn supports each monthly version for at least a year.

const clientId = process.env.LINKEDIN_CLIENT_ID
const clientSecret = process.env.LINKEDIN_CLIENT_SECRET

export const label = 'LinkedIn'
export const configured = Boolean(clientId && clientSecret)

export function authorizeUrl({ state, redirectUri }) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    scope: 'openid profile w_member_social',
  })
  return `https://www.linkedin.com/oauth/v2/authorization?${params}`
}

export async function connect({ code, redirectUri }) {
  const tokenRes = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  })
  const token = await json(tokenRes, 'LinkedIn token exchange')
  const meRes = await fetch('https://api.linkedin.com/v2/userinfo', {
    headers: { Authorization: `Bearer ${token.access_token}` },
  })
  const me = await json(meRes, 'LinkedIn profile')
  return {
    externalId: me.sub,
    displayName: me.name,
    accessToken: token.access_token,
    refreshToken: null,
    expiresAt: new Date(Date.now() + token.expires_in * 1000).toISOString(),
  }
}

export async function publish(conn, { text, linkUrl, title }) {
  const body = {
    author: `urn:li:person:${conn.externalId}`,
    commentary: escapeLittleText(text),
    visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  }
  // The API does not scrape link previews; an article attachment gives the post a link card.
  if (linkUrl) body.content = { article: { source: linkUrl, title } }

  const res = await fetch('https://api.linkedin.com/rest/posts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${conn.accessToken}`,
      'Content-Type': 'application/json',
      'Linkedin-Version': API_VERSION,
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`LinkedIn post failed (${res.status}): ${await res.text()}`)
  const urn = res.headers.get('x-restli-id')
  return { url: `https://www.linkedin.com/feed/update/${urn}/` }
}

// Prefills the LinkedIn composer; works without a connection or any API access.
export function intentUrl({ text, linkUrl }) {
  const full = linkUrl ? `${text}\n\n${linkUrl}` : text
  return `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(full)}`
}

// LinkedIn's "little text format" treats these characters as markup. "#" stays unescaped so
// hashtags keep working.
function escapeLittleText(text) {
  return text.replace(/[\\|{}@[\]()<>*_~]/g, '\\$&')
}

async function json(res, what) {
  if (!res.ok) throw new Error(`${what} failed (${res.status}): ${await res.text()}`)
  return res.json()
}
