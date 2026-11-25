<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Moments

A private place where family and close friends keep the moments that matter. Product words (Moment, Keepsake, Companion, Echo, Circle) are defined in `docs/scope/scope.md`.

## Stack

- **Language / Runtime**: TypeScript (strict), Node
- **Framework**: Next.js 16 App Router, React 19, one app (no separate API service)
- **Data**: MongoDB Atlas through Mongoose, Zod for input checks
- **Other services**: S3 compatible storage for photos, Backblaze B2 (AWS S3 client), Resend and React Email for mail, iron-session for the sign in cookie
- **Styling**: Tailwind CSS 4
- **Package manager**: pnpm
- **Hosting**: Vercel

The architecture spec is `docs/specs/0001-stack-architecture/index.md`. Its Circle Key sign in is replaced by accounts in specs 0002 and 0003.

## Build approach

Skateboard: ship the thinnest usable whole first, then grow it one useful release at a time.

## Commands

```bash
pnpm install
pnpm dev            # dev server
pnpm build
pnpm test           # vitest run (uses an in memory MongoDB)
pnpm typecheck
pnpm lint
pnpm format         # prettier on src
pnpm db:indexes     # build Mongo indexes (reads .env.local)
pnpm storage:check  # check the photo bucket and signed URLs (reads .env.local)
pnpm icons:build    # rebuild the app icons in public/icons
```

Copy `.env.example` to `.env.local` and fill it in. Never commit real values.

## Specs

Stored in `docs/specs/`. Format: `docs/specs/NNNN-title/index.md`. The feature plan is `docs/scope/scope.md`.

## Rules

- Mutations are Server Actions in `src/app/actions`. They check input, call `src/lib/data`, and never log passwords or tokens.
- App rules and database access live in `src/lib/data`; models in `src/models` stay thin.
- Server only modules start with `import "server-only"`.
- Route protection is `src/proxy.ts` (Next 16 name for middleware). It is an optimistic cookie check; pages and actions must still call `verifySession`.
- Run `pnpm build` before pushing. Tests do not catch everything the build does: a component that calls `usePathname` while wrapping pages with dynamic routes (such as `/moments/[id]`) fails the Vercel build.
- Photos stay private: signed storage URLs only, uploaded straight from the browser.
- Formatting is Prettier: semicolons, double quotes.
- Invite emails (spec 0020) go through `sendInviteEmail` in `src/lib/email.ts`; the rules and the sending are in `src/lib/data/invites.ts` and `invite-mail.ts`. The blurred photo uses `sharp`, which is a main dependency. Never run `pnpm build` while `pnpm dev` is running: they share `.next` and the dev server breaks.
- Mail is sent from `src/lib/email.ts`: through Gmail (`nodemailer`) when `GMAIL_USER` and `GMAIL_APP_PASSWORD` are both set, otherwise through Resend. Sign up needs a confirmed email before the first sign in (spec 0017).

## Agent skills

- Declined: Agent Skills and MCP servers for `nodemailer` (2026-11-16).

## Context files

- [src/lib/data/AGENTS.md](src/lib/data/AGENTS.md) (data layer: rules, errors, tests against in memory MongoDB)
- [src/components/ui/AGENTS.md](src/components/ui/AGENTS.md) (UI kit: tokens, dialog, toast, component tests)
- [src/components/circle/AGENTS.md](src/components/circle/AGENTS.md) (Circle screens: actions, nav badge, invite links)
- [src/components/settings/AGENTS.md](src/components/settings/AGENTS.md) (Settings sub pages and Edit profile: SubPage, top bar titles, theme choices)
