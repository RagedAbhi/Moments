# 0001. Adopt a single Next.js app on Vercel with MongoDB Atlas and Cloudflare R2

**Date**: 2026-11-06
**Status**: Accepted

> Note: the auth rows (Circle Key entry, `keyVersion` check, Circle Key rate limit, `CIRCLE_KEY` settings) are replaced by accounts in [0002](../0002-data-model/index.md) and [0003](../0003-sign-in/index.md). The rest of this spec stands.

> Note: photo storage (Cloudflare R2, its CORS rule and signing notes, and the `R2_*` settings) is amended by [0007](../0007-free-s3-photo-storage.md), which moves photos to a free S3 compatible bucket (Backblaze B2) with `S3_*` settings. The upload and read rules in this spec still hold.

## Summary

Moments is one Next.js app (one codebase that holds both the screens and the server code), written in TypeScript and hosted free on Vercel. Moment data lives in MongoDB Atlas, and photos live in Cloudflare R2 (a file storage service), uploaded straight from the phone. Entry uses a name plus the shared Circle Key, remembered with a signed cookie, so there are no accounts or passwords. The installable app comes from a web manifest, with no native wrapper. This keeps the whole thing small enough to finish in a day and costs roughly nothing at family scale.

## Decision

**Chosen option**: Option 1: One Next.js app, MongoDB Atlas, Cloudflare R2, on Vercel

Build Moments as a single Next.js App Router monolith, with MongoDB Atlas for data and Cloudflare R2 for photos, deployed to Vercel Hobby.

**Implementation skills**: `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.claude/skills/vercel-react-best-practices/`) · `vercel-composition-patterns` (`vercel-labs/agent-skills`, `.claude/skills/vercel-composition-patterns/`) · `deploy-to-vercel` (`vercel-labs/agent-skills`, `.claude/skills/deploy-to-vercel/`) · `shadcn` (`shadcn-ui/ui`, `.claude/skills/shadcn/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.claude/skills/nextjs-app-router-patterns/`) · `tailwind-css-patterns` (`giuseppe-trisciuoglio/developer-kit`, `.claude/skills/tailwind-css-patterns/`) · `pwa-development` (`alinaqi/maggy`, `.claude/skills/pwa-development/`)

## Proposed stack

| Layer | Choice | Reason |
|---|---|---|
| Product shape | Single monolith: one Next.js app, no separate API service | A family sized group needs one deploy, not services. |
| Language | TypeScript (strict mode), current Node LTS | Your stated comfort, and one language across screens and server. |
| Framework | Next.js App Router (current stable at scaffold time) | Screens, server code, and manifest in one project, with the biggest hosting and PWA knowledge base. |
| UI and styling | Tailwind CSS plus shadcn/ui primitives (components copied into the repo) | Fast to build, accessible parts you own, and design tokens map to the Look & feel feature. |
| Primary database | MongoDB Atlas free tier (M0), via Mongoose | Your choice and your familiarity. Companions are an id array with an index, so Lifeline is one lookup. |
| Data access | Mongoose with one cached connection per server instance | Schemas, validation, and indexes live in code. The cached connection avoids exhausting Atlas connections on serverless. |
| Validation | Zod on every Server Action and route handler input | One schema language for forms and API inputs. |
| Auth and session | Circle Key checked on the server against an env var, then a sealed, signed `httpOnly` cookie from `iron-session` | No accounts exist, so a hosted auth vendor does not fit. A vetted cookie library avoids hand rolled crypto. |
| Mutations | Server Actions for forms; route handlers only for signing upload URLs | Least code with App Router. |
| File storage | Cloudflare R2, browser uploads directly with short lived signed URLs | 10 GB free and no download fees. Direct upload avoids serverless body size limits and allows per photo progress. |
| Photo handling | In the browser, one photo at a time: apply EXIF orientation, resize to about 2000px, encode JPEG only (quality about 0.82), also make a small thumbnail, upload both | iPhone photos are large and often HEIC. Safari cannot encode WebP and silently falls back to a big PNG, so JPEG only. One at a time avoids crashing iOS tabs on large images. Re-encoding drops GPS data, which is good for privacy. |
| Upload mechanics | `XMLHttpRequest` with `upload.onprogress` (fetch has no upload progress); at most 3 at once; one retry each; per photo error state with a retry button; Save enabled only when all uploads finish | Gives the real progress and clear failures the scope asks for. |
| Photo reads | Signed R2 GET URLs minted by the server, with expiry rounded to 24 hour windows so the URL stays stable and the browser can cache; `Cache-Control: private, max-age=31536000, immutable` set at upload; plain `<img>`, not `next/image`; URLs re-fetched when the app returns to the foreground | Keeps photos private to the Circle. Stable URLs allow caching, and the refresh avoids broken images in an installed app resumed after expiry. |
| Route protection | Next.js middleware unseals the cookie and checks `keyVersion`, with no database call (Mongoose cannot run on the edge). Its matcher excludes the entry route, `/_next`, `manifest.webmanifest`, all icons, and `apple-touch-icon` | If icons or the manifest sit behind the gate, iPhone install gets no icon or name. |
| Session lifetime | Cookie `maxAge` about 400 days, renewed on each visit, plus a sign out action | Matches "remembered on their device". |
| Installable app | Next.js web manifest, Apple touch icons and iOS meta tags, `display: standalone`; service worker only if offline is later wanted | Installability needs no service worker, so no cache bugs on day one. |
| Hosting | Vercel Hobby (free), nearest region to Atlas | Zero ops and HTTPS included. Hobby is for non commercial use, which a private family app is. |
| Background jobs | None | Nothing in scope needs one. Add a database backed queue first if that changes. |
| Search | None | Not in scope. |
| Observability | Vercel logs only for now | Enough for a family app. Add Sentry if phone errors go unseen. |
| Tooling | pnpm, ESLint plus Prettier, Vitest for the Circle Key and session code only | Prototype workflow: a safety net only where a mistake would let the wrong person in. |

**Settled by the architect (not asked):**

- **Rate limiting the Circle Key:** count failed attempts per IP in a small Mongo collection with a TTL index (auto expiring rows), and refuse after 5 failures in 15 minutes. In memory counters do not work across serverless instances. Runner up: Vercel's built in firewall rules.
- **Rotating a leaked key:** the session cookie stores a `keyVersion` taken from an env var. Bumping it signs everyone out and requires the new key. Runner up: rotate only the signing secret, which also works but cannot tell old key holders apart.
- **Atlas network access:** Vercel has no fixed IPs on Hobby, so allow `0.0.0.0/0` and rely on a long random database password and a least privilege database user. Runner up: Atlas's Vercel integration.
- **R2 access:** bucket stays private. CORS allows the `PUT` method and the `content-type` and `cache-control` headers, from the production origin, `localhost`, and Vercel preview URLs.
- **R2 signing:** use the AWS SDK v3 S3 client with `requestChecksumCalculation: "WHEN_REQUIRED"` and region `auto` (the SDK's default checksum headers break R2 signed uploads), or `aws4fetch` as the lighter runner up.
- **Upload limits:** photos only (no video), 15 photos per Moment, each at most 5 MB after the browser resize. A signed PUT cannot set a size range, so the client declares exact size and type, the server signs `Content-Length` and `Content-Type` into the URL, and saving the Moment calls `HeadObject` on each key to check it exists at the declared size.
- **Upload order and keys:** the server creates the Moment id first. Keys look like `moments/{id}/{uuid}.jpg` and `moments/{id}/{uuid}-thumb.jpg`. Files from abandoned drafts are accepted as orphans for now.
- **Mongoose connection:** global cached promise, `maxPoolSize` about 5, `bufferCommands: false`, never imported in middleware. Set the Vercel function region to match the Atlas region. Atlas M0 pauses after long inactivity; the first request after a pause may fail, so resume it in the Atlas console.
- **Client IP for rate limiting:** first entry of `x-forwarded-for`. One household behind one router shares a lockout, which is accepted.
- **iPhone cookie jar:** the installed app keeps its own cookies, separate from Safari. Someone who entered in Safari must enter once more after installing, and the install hint says so.
- **EXIF:** read the capture date before re-encoding, to prefill the event date. The re-encode removes GPS data.
- **HEIC:** iOS Safari decodes it. If a browser cannot decode a file (some desktop browsers), show a clear message; lazy loading `heic2any` is an option if it becomes a problem.
- **Dates and time:** store instants as UTC `Date`. A Moment's event date is a calendar date string (`YYYY-MM-DD`) so it never shifts by timezone.
- **Repository layout:** `src/app` (routes), `src/lib` (db, session, r2), `src/models` (Mongoose), `src/components`. One package, no workspace tooling.

**Configuration required** (names only, never committed; set in Vercel and in `.env.local`):

- `MONGODB_URI`: Atlas connection string
- `CIRCLE_KEY`: the shared key people type to enter
- `CIRCLE_KEY_VERSION`: integer, bump to rotate
- `SESSION_SECRET`: at least 32 random characters for sealing the cookie
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`: R2 credentials for signing URLs

**Security model:** the app is private. Every route except the entry screen requires a valid session cookie. Photos are never public. No personal data beyond a display name is collected, so no compliance regime applies.

## Consequences

**Positive**:
- One codebase, one deploy, and a free running cost at this size.
- The same language and project hold screens, server code, and uploads.
- Direct to R2 uploads keep large photos off serverless functions, and show real progress.
- No auth vendor, no passwords, and a leaked key is fixable with one env change.

**Negative / tradeoffs**:
- MongoDB leaves the links between people, Moments, and Echoes to application code, not the database. The data model feature must name and test those rules (for example, a Companion id must be a real Circle member).
- Free tiers have limits: Atlas M0 is 512 MB and R2 is 10 GB. Both are ample for photos and text, but cap growth.
- Vercel Hobby is non commercial. Going commercial means a paid plan or a move.
- A shared key is a weak identity: anyone with the key can claim any name. This is accepted for a trusted group. Echo permissions rest on names, not proof.
- Open Atlas network access depends entirely on credential strength.
- Next.js and the tools here change quickly. Versions must be pinned and checked at scaffold time.

**Neutral**:
- Audio on photos is deferred. R2 and the upload path can take audio later without a stack change.
- No offline support until a service worker is added.

## Follow-up

- [ ] Scaffold the project and confirm it boots locally and builds (the "done when" of the Stack & architecture feature).
- [ ] Run `/architect data model` next. It must set the Mongo collections, indexes (Companion ids, event date), and the rules the database will not enforce.
- [ ] Run `/architect look & feel` and `/architect circle key entry` using the choices above.
- [ ] Verify current free tier limits for Atlas, R2, and Vercel before scaffolding, since these were chosen from knowledge, not a live web check.
- [ ] Set a spending alert on the Cloudflare account. R2 may require a card on file even on the free tier.
- [ ] Skills installed: the seven listed under Decision. The `jezweb/claude-skills@cloudflare-r2` install did not complete (its installer listed several skills and did not finish), so retry it with `npx skills add jezweb/claude-skills@cloudflare-r2` if you want it. No credible Mongoose skill exists, so none was added.
- [ ] MCP servers you chose, to connect yourself: `claude mcp add next-devtools npx next-devtools-mcp@latest` (needs a Next.js 16 or newer dev server) and `npx shadcn@latest mcp init --client claude`. These skills belong in root `AGENTS.md` under `## Agent skills` (run `/audit` or `/sync`).
- [ ] Decisions for later specs, found by the cross check:
  - Data model: a `people` collection created on entry by a normalised name (trim, NFC, lowercase key, original casing kept for display); the cookie stores `personId`. The Companion picker may create a placeholder person who becomes that person on first entry with the same name. The pinner is always a Companion.
  - Data model: event date allows `YYYY`, `YYYY-MM`, or `YYYY-MM-DD` strings. Place is free text with no map lookup.
  - Pin a Moment: authors can delete their own Moments and Echoes; no editing in Release 1. Orphan cleanup for abandoned uploads (optionally a `tmp/` prefix with a 1 day lifecycle rule).
  - The Hearth: newest first by `createdAt`, cursor paging of about 20. Lifeline: sort by event date ascending and include a person's Moments as Companion, author, or Echo author.
  - Install on your phone: icon sizes (180 apple touch, 192 and 512 manifest, one maskable), `viewport-fit=cover` with safe area padding, theme color, and status bar style; no startup images.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
