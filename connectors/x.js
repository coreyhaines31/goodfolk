// X: OAuth 2.0 Authorization Code with PKCE and the pay-per-use X API.
// Creating a post costs $0.015, or $0.20 when the post contains a URL (Dec 2026 rates).
// Access tokens last 2 hours; offline.access gives a refresh token, used before each post.

const clientId = process.env.X_CLIENT_ID
const clientSecret = process.env.X_CLIENT_SECRET

export const label = 'X'
export const configured = Boolean(clientId && clientSecret)

export function authorizeUrl({ state, redirectUri, codeChallenge }) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'tweet.read tweet.write users.read offline.access',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  })
  return `https://x.com/i/oauth2/authorize?${params}`
}

export async function connect({ code, redirectUri, codeVerifier }) {
  const token = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  })
  const meRes = await fetch('https://api.x.com/2/users/me', {
    headers: { Authorization: `Bearer ${token.access_token}` },
  })
  const { data: me } = await json(meRes, 'X profile')
  return { externalId: me.id, displayName: `@${me.username}`, ...tokenFields(token) }
}

export async function refresh(conn) {
  return tokenFields(await tokenRequest({ grant_type: 'refresh_token', refresh_token: conn.refreshToken }))
}

export async function publish(conn, { text, linkUrl }) {
  const res = await fetch('https://api.x.com/2/tweets', {
    method: 'POST',
    headers: { Authorization: `Bearer ${conn.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: linkUrl ? `${text} ${linkUrl}` : text }),
  })
  const { data } = await json(res, 'X post')
  return { url: `https://x.com/i/status/${data.id}` }
}

// Opens the X composer prefilled; works without a connection or any API access.
export function intentUrl({ text, linkUrl }) {
  const params = new URLSearchParams({ text })
  if (linkUrl) params.set('url', linkUrl)
  return `https://x.com/intent/post?${params}`
}

async function tokenRequest(fields) {
  const res = await fetch('https://api.x.com/2/oauth2/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
    },
    body: new URLSearchParams({ ...fields, client_id: clientId }),
  })
  return json(res, 'X token request')
}

function tokenFields(token) {
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? null,
    expiresAt: new Date(Date.now() + token.expires_in * 1000).toISOString(),
  }
}

async function json(res, what) {
  if (!res.ok) throw new Error(`${what} failed (${res.status}): ${await res.text()}`)
  return res.json()
}
