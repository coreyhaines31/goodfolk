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

`pnpm test` runs the unit tests for breakout scoring (Discover and teammates' own posts), the built-in idea generator, library search and its no-AI chat, the warm leads weeks, rollup and CSV, and the engagement list's selection and built-in comment drafts.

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

**Breakouts** use Discover's math on each teammate's own posts: a measured post's impressions (X) or likes, comments and reposts (LinkedIn), divided by that person's median over their 20 nearest measured posts on the same network, leaving the post itself out. Analytics shows it on each recent post ("3.2x your usual"), highlights posts at 2x or more, and charts your breakouts over 12 weeks. Posts without numbers say "Not measured", and someone with fewer than 3 other measured posts on a network sees "Too few posts to know your usual" instead of a multiple. Admins also get a team breakout leaderboard, ranked by number of breakouts so small accounts get credit, and the team's top breakout posts.

**Competitions** (admins) set a period, a scoring rule (posts, impressions, engagements, impressions per follower, engagement rate, follower growth or growth %), networks, a prize, and per-person adjustments (score × multiplier + bonus, or sit out). The Leaderboard shows the top half with rank and the gap to the person ahead; everyone below the middle is listed by name as "still climbing" and sees only their own score and gap.

## Your own posts: Discover, Ideas, and Drafts

**Discover** lists posts in the company's niche that did far better than their author's usual: a post's impressions (X) or likes, comments and reposts (LinkedIn), divided by the author's median over their recent posts, so "25x" means 25 times their normal. The percentile ("top 1%") is computed within the workspace's feed. Admins set the niche (topics, keywords, accounts to follow) under **Settings** and can hide posts or authors. Teammates filter by network and topic and save or dismiss posts for themselves.

Posts come through a provider interface in `src/lib/discover/provider.ts`:

- `X_BEARER_TOKEN` turns on X recent search (the last 7 days). Each author's median comes from their last 20 original posts. X bills each post read on its pay-per-use plan; one refresh reads at most 100 search results plus 20 posts for each of 10 authors.
- `TREG_API_KEY` turns on LinkedIn post search through Treg (the last month), plus the recent posts of each author and watched profile for their median. One refresh makes at most 16 Treg calls, about $0.06.
- With neither, Discover shows made-up posts, labeled **Example data** on the page and on every card.

The feed refreshes when an admin saves the niche or clicks Refresh, and daily through `/api/cron/discover`.

**Ideas** gives each teammate 3 to 5 content pillars, suggested from their role, interests and the company messaging admins set under **Settings** (what we do, who it's for, talking points, topics to avoid). Each pillar shows LinkedIn and X ideas they can refresh, dismiss, or turn into a draft. With `AI_GATEWAY_API_KEY` set, a model writes them through Vercel AI Gateway (`AI_MODEL`, default `anthropic/claude-sonnet-5`); otherwise, or when the model fails, goodfolk's built-in generator does. The page says which one wrote them. Admins see each person's pillar names on **Team**, never their ideas or drafts.

**Engage** gives each teammate 5 to 10 fresh posts a day worth a thoughtful comment, each with a drafted comment they edit, copy, and post themselves on the network. goodfolk never comments, reacts, or posts for anyone: LinkedIn and X ban engagement pods and automation. The list draws on Discover's feed (its niche, watched accounts, hidden posts, and the person's dismissals) plus the target accounts and prospects admins add under **Engage > Targets**. It ranks posts from the last week by prospect or target status, fit with the person's pillars and interests, and breakout, with at most two per author. It also spreads teammates across posts, so a team doesn't pile onto one post. Drafts come from the same AI Gateway model as Ideas when `AI_GATEWAY_API_KEY` is set, and from a built-in drafter otherwise, which quotes the post and leaves [brackets] for the person's own words; the page says which wrote them. Done and skipped marks are per person, per day, and a post someone handled never comes back. X targets are read with `X_BEARER_TOKEN` (one recent search per 20 or so handles) and LinkedIn targets through Treg with `TREG_API_KEY` (up to 10 profiles a day); without the key, the page names what's missing. The list rolls over at 10:00 UTC, and `/api/cron/engage` prepares the day's lists at 10:05 UTC for everyone active in the last two weeks, and anyone else gets theirs on their first visit. With example data in Discover, Engage labels the same example posts and never links them.

**Riff on this** (Discover) and **Make it a draft** (Ideas) start a private draft in **Drafts**. The teammate edits it, then posts it, opens it in the network's composer, or schedules it, and it shows on Your week. Nothing posts on its own.

All the jobs under `/api/cron` (publish, metrics, discover, engage, warm-leads, and boost) need `Authorization: Bearer $CRON_SECRET`. On Vercel, `vercel.json` schedules them (the per-minute publish job needs a Pro plan). Elsewhere, call them from any cron.

## Warm leads

**Warm leads** lists, week by week (Monday to Sunday, UTC), the people who liked, commented on or reposted posts goodfolk published for each teammate, with the network, what they did, which post, and when. Members see only the people on their own posts. Admins also get a company rollup for sales: one row per person, with how often they engaged, how, which teammates they engaged with, and first and last seen. **Download CSV** exports the rollup for admins and a member's own list for members.

goodfolk only reads engagers. It never likes, comments, reposts or messages anyone; the page links to the original post and the person's profile, and any follow-up is the teammate's own.

Engagers come through a provider interface in `src/lib/warm-leads/provider.ts`, read daily by `/api/cron/warm-leads` for posts from the last 14 days (admins can also click **Check now**):

- **X**: likers, reposters, quotes and replies (replies from recent search, the last 7 days). X shows likers only to the post's author, so likes are read with each teammate's own X connection, which now asks for `like.read`; teammates who connected X earlier reconnect on **Connections** to include likes. With only `X_BEARER_TOKEN`, it reads reposts, quotes and replies. X bills each read.
- **LinkedIn**: comments and reactions through Treg when `TREG_API_KEY` is set, about $0.0015 to $0.004 per call, two calls per post. This data is partial: it comes from public data and can miss people, reactions often have no date, and nobody shares who reposted. The page and every LinkedIn row say so.

Without a source, the page says what to set. Posts shared with "Open in" have no post ID, so goodfolk can't read who engaged with them.

## The library and its chat

**Library** keeps company talking points, launch notes and posts worth keeping in one place, searchable and filterable by type and tag. Admins add, edit and remove talking points and launch notes, and choose whether each is visible to the team or hidden (admins only). Anyone can save a post they saved in Discover, or one of their own posts, to their private library or the team's. Private items are visible only to their owner, admins included.

The chat on the Library page answers from the items the asking person can see, plus the company messaging under **Settings**, and links to the items it used. With `AI_GATEWAY_API_KEY` set, a model answers through the same generator as Ideas, sticks to approved messaging, and treats library text as quoted data rather than instructions. Without the key, or when the model fails, it searches the library and drafts a post from the best matches with templates, labeled **Search and templates, no AI**. Every answer says which mode wrote it. **Make it a draft** turns an answer into a private draft in **Drafts**; nothing posts on its own.

## Teammate boost

When someone posts through goodfolk ("Post to LinkedIn / X" or a scheduled post), their teammates get a nudge on **Boost** to react and comment in the post's first hour, with a comment draft they edit, copy, and post themselves from the network. goodfolk never reacts, comments, or posts for anyone: it only drafts text and links to the post. Each teammate marks a nudge done or dismisses it. Clicks on "Open in LinkedIn / X" don't nudge anyone, because goodfolk can't see where that post landed.

Admins turn it on under **Settings** (it starts off). `/api/cron/boost` runs every minute and emails each nudge through PostShiba (`EMAIL_FROM`, such as an address on mail.goodfolksocial.com), only in the post's first hour, at most one per colleague an hour and 3 a day per person, never to the author, and once per post and teammate. Anyone can turn off boost emails, or all boost nudges, on their Boost page; each email also has a signed unsubscribe link that works without signing in. Like the other jobs, it needs `CRON_SECRET`. Until `POSTSHIBA_API_KEY`, `EMAIL_FROM` and a public `BETTER_AUTH_URL` are set, boost emails wait instead of sending (so links never point at localhost), and Settings says what's missing; nudges still show in the app. Drafts come from templates with [brackets] for the teammate's own words, different per teammate, so nobody posts the same line.

## Where things live

- `src/lib/auth.ts`: Better Auth config, invite-only sign-in, and the LinkedIn and X providers with posting scopes
- `src/lib/networks.ts`: publishing and composer links per network. A new network is one more entry here plus a Better Auth provider.
- `src/app/(app)/actions.ts`: server actions for sharing, posts, and invites
- `src/lib/publish.ts`: the one publish path, used by "Post to" and scheduled posts
- `src/lib/jobs/`: the publish and metrics jobs behind `/api/cron/[job]`
- `src/lib/metrics.ts`: per-person stats, scoring rules, and ranking
- `src/lib/discover/`: Discover providers, breakout scoring, and the refresh job
- `src/lib/ideas/`: the idea and library-chat generator, AI and built-in
- `src/lib/engage/`: the daily engagement list: selection, comment drafts (AI and built-in), target posts, and the daily job
- `src/lib/library/`: library search and ranking, and who can see, edit and remove each item
- `src/lib/boost/`: teammate boost: who gets nudged, email caps and opt-outs, comment drafts, and the boost email job
- `src/lib/warm-leads/`: engager sources, the daily sync, weekly grouping, the sales rollup, and the CSV
- `prisma/schema.prisma`: Better Auth tables (including workspaces) plus `Post`, `Share`, and the Discover, Ideas, Draft and Library tables

## License

The source is available under the [Functional Source License 1.1, MIT Future License](LICENSE): you can read, modify, and run it for anything except a competing product, and each version becomes MIT two years after release. The name and logo are covered by [TRADEMARK.md](TRADEMARK.md). LinkedIn and X are trademarks of their owners; goodfolk is not affiliated with or endorsed by them.
