<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## goodfolk

- Use pnpm 10 (pinned in `packageManager`). pnpm 12 mislinks the `prisma` package.
- Better Auth owns sign-in, sessions, and LinkedIn/X OAuth tokens (`Account` rows, encrypted). Get a fresh token with `auth.api.getAccessToken`; never read `Account.accessToken` directly.
- Locally, `pnpm db:dev` runs Prisma's single-connection Postgres; `src/lib/db.ts` releases idle connections for it.
- shadcn's `Button` defaults to `type="button"`; form submit buttons need `type="submit"`.
