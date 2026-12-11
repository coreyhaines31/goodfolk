import express from 'express'
import { randomBytes, createHash } from 'node:crypto'
import { db, encrypt, decrypt, newToken } from './db.js'
import * as linkedin from './connectors/linkedin.js'
import * as x from './connectors/x.js'

const connectors = { linkedin, x }
const PORT = Number(process.env.PORT || 3000)
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '')
const secureCookie = BASE_URL.startsWith('https://')

const app = express()
app.set('trust proxy', true)
app.use(express.urlencoded({ extended: false }))
app.use(express.static('public'))

// ---------- HTML helpers ----------

class Raw {
  constructor(s) {
    this.s = s
  }
}
const render = (v) =>
  v instanceof Raw ? v.s
  : Array.isArray(v) ? v.map(render).join('')
  : v == null || v === false ? ''
  : String(v).replace(/[&<>\"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const html = (strings, ...vals) => new Raw(strings.reduce((out, s, i) => out + s + (i < vals.length ? render(vals[i]) : ''), ''))

function page(req, res, title, body) {
  const u = req.user
  res.send(
    render(html`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · goodfolk</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <header>
    <a class="brand" href="/">goodfolk</a>
    ${u && html`<nav>
      <a href="/">Feed</a>
      <a href="/leaderboard">Leaderboard</a>
      <a href="/connections">Connections</a>
      ${u.role === 'admin' && html`<a href="/admin/posts/new">New post</a><a href="/team">Team</a>`}
      <form method="post" action="/logout"><button class="link">Sign out</button></form>
    </nav>`}
  </header>
  <main>
    ${req.query.ok && html`<p class="flash ok">${req.query.ok}</p>`}
    ${req.query.err && html`<p class="flash err">${req.query.err}</p>`}
    ${body}
  </main>
</body>
</html>`),
  )
}

const go = (res, path, msg = {}) => res.redirect(303, `${path}${Object.keys(msg).length ? `?${new URLSearchParams(msg)}` : ''}`)

// ---------- Sessions ----------

const cookieName = 'gf_session'
function readCookie(req) {
  const match = (req.headers.cookie || '').match(new RegExp(`(?:^|; )${cookieName}=([^;]+)`))
  return match?.[1]
}

app.use((req, res, next) => {
  const token = readCookie(req)
  req.user = token
    ? db.prepare('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token = ?').get(token)
    : undefined
  next()
})

function startSession(res, userId) {
  const token = newToken()
  db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, userId)
  res.cookie(cookieName, token, { httpOnly: true, sameSite: 'lax', secure: secureCookie, maxAge: 365 * 864e5 })
}

const userCount = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n

function requireUser(req, res, next) {
  if (req.user) return next()
  if (userCount() === 0) return go(res, '/setup')
  return go(res, '/login')
}
function requireAdmin(req, res, next) {
  if (req.user?.role === 'admin') return next()
  res.status(403).send('Admins only')
}

// ---------- Setup and sign-in ----------

app.get('/setup', (req, res) => {
  if (userCount() > 0) return go(res, '/')
  page(req, res, 'Set up', html`
    <h1>Set up goodfolk</h1>
    <p>You'll be the first admin. You can invite your team next.</p>
    <form method="post" action="/setup" class="stack">
      <label>Your name <input name="name" required></label>
      <label>Work email <input name="email" type="email" required></label>
      <button>Create workspace</button>
    </form>`)
})

app.post('/setup', (req, res) => {
  if (userCount() > 0) return go(res, '/')
  const { lastInsertRowid } = db
    .prepare("INSERT INTO users (name, email, role) VALUES (?, ?, 'admin')")
    .run(req.body.name.trim(), req.body.email.trim().toLowerCase())
  startSession(res, lastInsertRowid)
  go(res, '/team', { ok: 'Workspace created. Invite your teammates below.' })
})

app.get('/login', (req, res) => {
  page(req, res, 'Sign in', html`
    <h1>Sign in</h1>
    <p>goodfolk uses sign-in links. Ask your goodfolk admin to send you one.</p>`)
})

function loginLink(token) {
  return db
    .prepare("SELECT login_links.*, users.name FROM login_links JOIN users ON users.id = user_id WHERE token = ? AND expires_at > datetime('now')")
    .get(token)
}

// A GET only shows a button: chat apps fetch links to preview them, which must not use up the link.
app.get('/login/:token', (req, res) => {
  const link = loginLink(req.params.token)
  if (!link) return page(req, res, 'Link expired', html`<h1>This link has expired</h1><p>Ask your admin for a new one.</p>`)
  page(req, res, 'Sign in', html`
    <h1>Welcome, ${link.name}</h1>
    <form method="post"><button>Sign in to goodfolk</button></form>`)
})

app.post('/login/:token', (req, res) => {
  const link = loginLink(req.params.token)
  if (!link) return go(res, `/login/${req.params.token}`)
  db.prepare('DELETE FROM login_links WHERE token = ?').run(link.token)
  startSession(res, link.user_id)
  go(res, '/connections', { ok: 'Signed in. Connect your accounts to share in one click.' })
})

app.post('/logout', (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(readCookie(req) ?? '')
  res.clearCookie(cookieName)
  go(res, '/login')
})

// ---------- Feed and sharing ----------

app.get('/', requireUser, (req, res) => {
  const posts = db.prepare("SELECT * FROM posts WHERE status = 'active' ORDER BY id DESC").all()
  const counts = db.prepare('SELECT post_id, COUNT(DISTINCT user_id) AS n FROM shares GROUP BY post_id').all()
  const countBy = Object.fromEntries(counts.map((r) => [r.post_id, r.n]))
  const mine = new Set(
    db.prepare('SELECT post_id, network FROM shares WHERE user_id = ?').all(req.user.id).map((r) => `${r.post_id}:${r.network}`),
  )
  const connected = new Set(db.prepare('SELECT network FROM connections WHERE user_id = ?').all(req.user.id).map((r) => r.network))

  const shareForm = (post, network) => {
    const text = post[`${network}_text`]
    if (!text) return ''
    const c = connectors[network]
    const direct = c.configured && connected.has(network)
    return html`
      <form method="post" action="/posts/${post.id}/share" class="share ${network}">
        <input type="hidden" name="network" value="${network}">
        <label>${c.label}
          <textarea name="text" rows="5" ${network === 'x' && html`data-x-count data-has-link="${post.link_url ? 1 : 0}"`}>${text}</textarea>
        </label>
        ${network === 'x' && html`<small class="count"></small>`}
        <div class="actions">
          ${direct && html`<button name="method" value="api">Post to ${c.label}</button>`}
          <button name="method" value="intent" class="${direct ? 'secondary' : ''}" formtarget="_blank">Open in ${c.label}</button>
          ${mine.has(`${post.id}:${network}`) && html`<span class="done">✓ You shared this</span>`}
        </div>
      </form>`
  }

  page(req, res, 'Feed', html`
    <h1>Posts to share</h1>
    ${posts.length === 0 && html`<p class="empty">Nothing to share yet.${req.user.role === 'admin' && html` <a href="/admin/posts/new">Add the first post</a>.`}</p>`}
    ${posts.map(
      (post) => html`
      <article class="card">
        <div class="card-head">
          <h2>${post.title}</h2>
          <span class="muted">${countBy[post.id] ?? 0} shared</span>
        </div>
        ${post.link_url && html`<p><a href="${post.link_url}" target="_blank" rel="noopener">${post.link_url}</a></p>`}
        ${post.notes && html`<p class="notes">${post.notes}</p>`}
        <p class="muted">Edit the text to make it yours, then share.</p>
        ${shareForm(post, 'linkedin')}
        ${shareForm(post, 'x')}
        ${req.user.role === 'admin' && html`
          <form method="post" action="/admin/posts/${post.id}/archive"><button class="link">Archive</button></form>`}
      </article>`,
    )}
    <script>
      // X counts every link as 23 characters, plus a space before it.
      for (const ta of document.querySelectorAll('[data-x-count]')) {
        const out = ta.closest('form').querySelector('.count')
        const update = () => {
          const n = [...ta.value].length + (ta.dataset.hasLink === '1' ? 24 : 0)
          out.textContent = n + ' / 280'
          out.classList.toggle('over', n > 280)
        }
        ta.addEventListener('input', update)
        update()
      }
    </script>`)
})

function getConnection(userId, network) {
  const row = db.prepare('SELECT * FROM connections WHERE user_id = ? AND network = ?').get(userId, network)
  if (!row) return null
  return {
    externalId: row.external_id,
    displayName: row.display_name,
    accessToken: decrypt(row.access_token),
    refreshToken: decrypt(row.refresh_token),
    expiresAt: row.expires_at,
  }
}

function saveConnection(userId, network, c) {
  db.prepare(
    `INSERT INTO connections (user_id, network, external_id, display_name, access_token, refresh_token, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, network) DO UPDATE SET external_id = excluded.external_id, display_name = excluded.display_name,
       access_token = excluded.access_token, refresh_token = excluded.refresh_token, expires_at = excluded.expires_at`,
  ).run(userId, network, c.externalId, c.displayName, encrypt(c.accessToken), encrypt(c.refreshToken), c.expiresAt)
}

const recordShare = (postId, userId, network, method, url = null) =>
  db.prepare('INSERT INTO shares (post_id, user_id, network, method, external_url) VALUES (?, ?, ?, ?, ?)').run(postId, userId, network, method, url)

app.post('/posts/:id/share', requireUser, async (req, res) => {
  const post = db.prepare("SELECT * FROM posts WHERE id = ? AND status = 'active'").get(req.params.id)
  const network = req.body.network
  const c = connectors[network]
  if (!post || !c) return res.status(404).send('Not found')
  const text = (req.body.text || post[`${network}_text`]).trim()
  const linkUrl = post.link_url || undefined

  // Without a connection, open the network's own composer prefilled. We count the click as a share.
  let conn = c.configured ? getConnection(req.user.id, network) : null
  if (req.body.method !== 'api' || !conn) {
    recordShare(post.id, req.user.id, network, 'intent')
    return res.redirect(303, c.intentUrl({ text, linkUrl }))
  }

  try {
    if (new Date(conn.expiresAt) < new Date(Date.now() + 60_000)) {
      if (!c.refresh || !conn.refreshToken) {
        return go(res, '/connections', { err: `Your ${c.label} connection expired. Reconnect it to keep posting.` })
      }
      conn = { ...conn, ...(await c.refresh(conn)) }
      saveConnection(req.user.id, network, conn)
    }
    const { url } = await c.publish(conn, { text, linkUrl, title: post.title })
    recordShare(post.id, req.user.id, network, 'api', url)
    go(res, '/', { ok: `Posted to ${c.label}: ${url}` })
  } catch (err) {
    console.error(err)
    go(res, '/', { err: `${c.label} didn't accept the post. ${err.message.slice(0, 300)}` })
  }
})

// ---------- Connections (OAuth) ----------

const pendingAuth = new Map() // state -> { userId, network, codeVerifier, at }
const redirectUri = (network) => `${BASE_URL}/oauth/${network}/callback`

app.get('/connections', requireUser, (req, res) => {
  const rows = db.prepare('SELECT network, display_name, expires_at FROM connections WHERE user_id = ?').all(req.user.id)
  const byNetwork = Object.fromEntries(rows.map((r) => [r.network, r]))
  page(req, res, 'Connections', html`
    <h1>Your accounts</h1>
    <p>Connect once and goodfolk posts for you in one click. You can always use "Open in…" instead, which needs no connection.</p>
    ${Object.entries(connectors).map(([network, c]) => {
      const row = byNetwork[network]
      return html`
        <div class="card row">
          <div>
            <strong>${c.label}</strong><br>
            ${!c.configured ? html`<span class="muted">Not set up by your admin yet</span>`
            : row ? html`<span class="muted">Connected as ${row.display_name}${network === 'linkedin' && ` · expires ${row.expires_at.slice(0, 10)}`}</span>`
            : html`<span class="muted">Not connected</span>`}
          </div>
          ${c.configured && html`<div class="actions">
            <a class="button ${row ? 'secondary' : ''}" href="/connect/${network}">${row ? 'Reconnect' : 'Connect'}</a>
            ${row && html`<form method="post" action="/connections/${network}/delete"><button class="link">Disconnect</button></form>`}
          </div>`}
        </div>`
    })}`)
})

app.get('/connect/:network', requireUser, (req, res) => {
  const c = connectors[req.params.network]
  if (!c?.configured) return res.status(404).send('Not available')
  const state = newToken()
  const codeVerifier = randomBytes(32).toString('base64url')
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')
  pendingAuth.set(state, { userId: req.user.id, network: req.params.network, codeVerifier, at: Date.now() })
  res.redirect(c.authorizeUrl({ state, redirectUri: redirectUri(req.params.network), codeChallenge }))
})

app.get('/oauth/:network/callback', requireUser, async (req, res) => {
  const pending = pendingAuth.get(req.query.state)
  pendingAuth.delete(req.query.state)
  const network = req.params.network
  if (!pending || pending.userId !== req.user.id || pending.network !== network || Date.now() - pending.at > 600_000) {
    return go(res, '/connections', { err: 'That sign-in attempt expired. Try connecting again.' })
  }
  if (req.query.error) return go(res, '/connections', { err: `${connectors[network].label}: ${req.query.error_description || req.query.error}` })
  try {
    const conn = await connectors[network].connect({ code: req.query.code, redirectUri: redirectUri(network), codeVerifier: pending.codeVerifier })
    saveConnection(req.user.id, network, conn)
    go(res, '/connections', { ok: `Connected ${connectors[network].label} as ${conn.displayName}.` })
  } catch (err) {
    console.error(err)
    go(res, '/connections', { err: `Couldn't connect ${connectors[network].label}. ${err.message.slice(0, 300)}` })
  }
})

app.post('/connections/:network/delete', requireUser, (req, res) => {
  db.prepare('DELETE FROM connections WHERE user_id = ? AND network = ?').run(req.user.id, req.params.network)
  go(res, '/connections', { ok: 'Disconnected.' })
})

// ---------- Leaderboard ----------

app.get('/leaderboard', requireUser, (req, res) => {
  const rows = db
    .prepare(
      `SELECT users.name, COUNT(shares.id) AS total,
         COALESCE(SUM(shares.network = 'linkedin'), 0) AS linkedin, COALESCE(SUM(shares.network = 'x'), 0) AS x
       FROM users LEFT JOIN shares ON shares.user_id = users.id AND shares.created_at >= datetime('now', '-30 days')
       GROUP BY users.id ORDER BY total DESC, users.name`,
    )
    .all()
  page(req, res, 'Leaderboard', html`
    <h1>Leaderboard</h1>
    <p class="muted">Shares in the last 30 days.</p>
    <table>
      <thead><tr><th></th><th>Name</th><th>LinkedIn</th><th>X</th><th>Total</th></tr></thead>
      <tbody>${rows.map((r, i) => html`<tr><td>${i + 1}</td><td>${r.name}</td><td>${r.linkedin}</td><td>${r.x}</td><td><strong>${r.total}</strong></td></tr>`)}</tbody>
    </table>`)
})

// ---------- Admin: posts ----------

app.get('/admin/posts/new', requireUser, requireAdmin, (req, res) => {
  page(req, res, 'New post', html`
    <h1>New post for the team</h1>
    <form method="post" action="/admin/posts" class="stack">
      <label>Title <small>Only your team sees this</small><input name="title" required placeholder="Launch: v2 is live"></label>
      <label>Link <small>Optional. Added to both posts.</small><input name="link_url" type="url" placeholder="https://"></label>
      <label>Suggested LinkedIn text <textarea name="linkedin_text" rows="6"></textarea></label>
      <label>Suggested X text <small>Up to 256 characters when there's a link</small><textarea name="x_text" rows="3"></textarea></label>
      <label>Notes for the team <small>Optional. Context, talking points, what not to say.</small><textarea name="notes" rows="2"></textarea></label>
      <button>Publish to team</button>
    </form>`)
})

app.post('/admin/posts', requireUser, requireAdmin, (req, res) => {
  const f = Object.fromEntries(['title', 'link_url', 'linkedin_text', 'x_text', 'notes'].map((k) => [k, (req.body[k] || '').trim()]))
  if (!f.linkedin_text && !f.x_text) return go(res, '/admin/posts/new', { err: 'Add suggested text for LinkedIn, X, or both.' })
  db.prepare('INSERT INTO posts (title, link_url, linkedin_text, x_text, notes, created_by) VALUES (?, ?, ?, ?, ?, ?)').run(
    f.title, f.link_url, f.linkedin_text, f.x_text, f.notes, req.user.id,
  )
  go(res, '/', { ok: 'Posted to the team feed.' })
})

app.post('/admin/posts/:id/archive', requireUser, requireAdmin, (req, res) => {
  db.prepare("UPDATE posts SET status = 'archived' WHERE id = ?").run(req.params.id)
  go(res, '/', { ok: 'Archived.' })
})

// ---------- Admin: team ----------

function teamPage(req, res, newLink) {
  const members = db
    .prepare(
      `SELECT users.*, (SELECT COUNT(*) FROM shares WHERE user_id = users.id) AS shares,
         (SELECT GROUP_CONCAT(network, ', ') FROM connections WHERE user_id = users.id) AS networks
       FROM users ORDER BY users.name`,
    )
    .all()
  page(req, res, 'Team', html`
    <h1>Team</h1>
    ${newLink && html`
      <div class="card highlight">
        <p>Send this sign-in link to <strong>${newLink.name}</strong>. It works once and expires in 7 days.</p>
        <input readonly value="${newLink.url}" onclick="this.select()">
      </div>`}
    <form method="post" action="/team" class="inline">
      <input name="name" placeholder="Name" required>
      <input name="email" type="email" placeholder="Email" required>
      <select name="role"><option value="member">Member</option><option value="admin">Admin</option></select>
      <button>Invite</button>
    </form>
    <table>
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Connected</th><th>Shares</th><th></th></tr></thead>
      <tbody>${members.map(
        (m) => html`<tr>
          <td>${m.name}</td><td>${m.email}</td><td>${m.role}</td><td>${m.networks || '—'}</td><td>${m.shares}</td>
          <td><form method="post" action="/team/${m.id}/link"><button class="link">Sign-in link</button></form></td>
        </tr>`,
      )}</tbody>
    </table>`)
}

function createLoginLink(user) {
  const token = newToken()
  db.prepare("INSERT INTO login_links (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+7 days'))").run(token, user.id)
  return { name: user.name, url: `${BASE_URL}/login/${token}` }
}

app.get('/team', requireUser, requireAdmin, (req, res) => teamPage(req, res))

app.post('/team', requireUser, requireAdmin, (req, res) => {
  const email = req.body.email.trim().toLowerCase()
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return go(res, '/team', { err: `${email} is already on the team.` })
  const role = req.body.role === 'admin' ? 'admin' : 'member'
  const { lastInsertRowid } = db.prepare('INSERT INTO users (name, email, role) VALUES (?, ?, ?)').run(req.body.name.trim(), email, role)
  teamPage(req, res, createLoginLink({ id: lastInsertRowid, name: req.body.name.trim() }))
})

app.post('/team/:id/link', requireUser, requireAdmin, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id)
  if (!user) return go(res, '/team')
  teamPage(req, res, createLoginLink(user))
})

app.listen(PORT, () => {
  console.log(`goodfolk on ${BASE_URL}`)
  for (const c of Object.values(connectors)) console.log(`  ${c.label}: ${c.configured ? 'API connector on' : 'composer links only (no client ID set)'}`)
})
