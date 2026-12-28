# goodfolk

Employee-generated content for a small team. An admin posts something worth sharing, with suggested text for LinkedIn and X. Teammates edit the text to sound like themselves and share it from their own accounts. A leaderboard shows who's sharing.

Built with Next.js 16, Prisma 7 (Postgres), Better Auth, Tailwind, shadcn/ui, and PostShiba.

## Run it locally

```sh
pnpm install
pnpm db:dev                # local Postgres; copy the postgres:// URL it prints
cp .env.example .env       # set DATABASE_URL, BETTER_AUTH_SECRET, ADMIN_EMAILS
pnpm db:migrate
pnpm dev
```

Sign in at `/login` with an email in `ADMIN_EMAILS` and create your workspace. Without `POSTSHIBA_API_KEY`, the sign-in link prints to the server log. Invite teammates from **Team**; each invite emails a sign-in link. Nobody else can sign in.

Each company is a workspace (Better Auth's organization plugin), with owner, admin, and member roles. Posts and shares carry an `organizationId`, and every query filters on the session's active workspace. Only `ADMIN_EMAILS` can create workspaces; someone on several teams switches between them from the sidebar.

## Two ways to share

**Open in LinkedIn / Open in X** works with no setup. It opens the network's own post box with the text filled in, and the teammate presses Post. goodfolk counts the click as a share.

**Post to LinkedIn / Post to X** posts directly once a teammate connects the account under **Connections**. It appears when that network's client ID and secret are set. Better Auth runs the OAuth flow, stores the tokens encrypted on the `Account` table, and refreshes X tokens before posting.

## Set up LinkedIn (about 15 minutes, no review)

1. Create an app at <https://www.linkedin.com/developers/apps>. LinkedIn requires a company Page to associate it with.
2. Under **Products**, add **Share on LinkedIn** and **Sign In with LinkedIn using OpenID Connect**. Both are self-serve.
3. Under **Auth**, add the redirect URL `BETTER_AUTH_URL/api/auth/callback/linkedin`.
4. Set `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`.

Tokens last 60 days and self-serve apps get no refresh token, so teammates reconnect every two months. Reading posts back or per-post analytics needs LinkedIn's reviewed Community Management API.

## Set up X (about 15 minutes, costs per post)

1. Create a project and app at <https://console.x.com> and buy credits. The X API is pay-per-use: $0.015 per post, or **$0.20 per post that contains a link**.
2. In **User authentication settings**, turn on OAuth 2.0 as a **Web App** (confidential client) with **Read and write** permissions, and add the callback `BETTER_AUTH_URL/api/auth/callback/twitter`.
3. Set `X_CLIENT_ID` and `X_CLIENT_SECRET`.

## The program: scheduling, analytics, competitions

**Your week** lets each teammate make a few posts their own and time them. `/api/cron/publish` runs every minute and posts what's due from the teammate's own account. A post that fails keeps its text, shows on Your week with "Post it now" and "Edit and reschedule", and emails its author.

**Analytics** reads numbers back once a day through `/api/cron/metrics`: X impressions, likes, replies, reposts, and followers with each person's own token; LinkedIn likes, comments, reposts, and followers through Treg when `TREG_API_KEY` is set. LinkedIn impressions need LinkedIn's Community Management API approval, so competitions that score impressions count X only until then. Teammates add their LinkedIn profile link on **Connections**.

**Competitions** (admins) set a period, a scoring rule (posts, impressions, engagements, impressions per follower, engagement rate, follower growth or growth %), networks, a prize, and per-person adjustments (score × multiplier + bonus, or sit out). The Leaderboard shows the top half with rank and the gap to the person ahead; everyone below the middle is listed by name as "still climbing" and sees only their own score and gap.

Both jobs need `Authorization: Bearer $CRON_SECRET`. On Vercel, `vercel.json` schedules them (the per-minute publish job needs a Pro plan). Elsewhere, call them from any cron.

## Where things live

- `src/lib/auth.ts`: Better Auth config, invite-only sign-in, and the LinkedIn and X providers with posting scopes
- `src/lib/networks.ts`: publishing and composer links per network. A new network is one more entry here plus a Better Auth provider.
- `src/app/(app)/actions.ts`: server actions for sharing, posts, and invites
- `src/lib/publish.ts`: the one publish path, used by "Post to" and scheduled posts
- `src/lib/jobs/`: the publish and metrics jobs behind `/api/cron/[job]`
- `src/lib/metrics.ts`: per-person stats, scoring rules, and ranking
- `prisma/schema.prisma`: Better Auth tables (including workspaces) plus `Post` and `Share`

## License

The source is available under the [Functional Source License 1.1, MIT Future License](LICENSE): you can read, modify, and run it for anything except a competing product, and each version becomes MIT two years after release. The name and logo are covered by [TRADEMARK.md](TRADEMARK.md). LinkedIn and X are trademarks of their owners; goodfolk is not affiliated with or endorsed by them.
