# 0007. Store photos in a free S3 compatible bucket (Backblaze B2) instead of Cloudflare R2

**Date**: 2026-11-09
**Status**: Accepted

> Amends [0001](0001-stack-architecture/index.md): only its photo storage rows (the "File storage" row, "R2 access", "R2 signing" and the R2 variables). Everything else in 0001 stands. The upload and safety rules in [0006](0006-pin-a-moment/index.md) stay exactly as they are.

## Summary

Photos move from Cloudflare R2 to a free Backblaze B2 bucket, because R2 appears to need a payment method on file and you want the app to run free with no card. B2 speaks the same S3 language, so the signed upload flow does not change: the browser still uploads straight to storage with a short lived signed link. The storage settings get neutral names (`S3_*`) so any S3 compatible store can be used later by changing values only. A small check script proves the bucket really works before you rely on it.

## Context

Moments keeps photos in a private bucket and uploads them straight from the browser with signed links (spec 0001, spec 0006). The first choice was Cloudflare R2. Its free tier is generous (10 GB), but its own get started page says to "complete the checkout flow to add an R2 subscription", so a payment method is likely needed even on the free tier. The R2 values in `.env.local` are still empty, so no photo has ever been uploaded and there is nothing to move.

The project goal is to run for free with no payment setup. The code already talks to storage only through the AWS S3 client in `src/lib/r2.ts`, which makes the provider a matter of endpoint, region and keys. What is unknown is how each free provider handles the exact signed headers we use (content type, content length and cache control on a browser PUT) and its browser CORS rules.

## Requirements

**User stories**:
- As the person who runs Moments, I want photo storage that costs nothing and needs no payment method, so that the app stays free.
- As the person who runs Moments, I want to change storage provider by changing settings only, so that a future move does not need code changes.
- As a person using Moments, I want sharing photos to work exactly as before, so that nothing feels different.

**Acceptance criteria** (the contract, each independently checkable):
- **AC-1**: Storage is configured by `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`. If any is missing, the first storage call fails with an error that names the missing variables. No `R2_` name remains in code, tests, `.env.example` or comments.
- **AC-2**: An upload link still allows exactly one `image/jpeg` file of the declared size, with `content-length`, `content-type` and `cache-control` among the signed headers, and lasts 10 minutes (spec 0006 AC-16, unchanged).
- **AC-3**: A read link is still the same link all day (UTC day) and lasts 48 hours (spec 0006 AC-21, unchanged).
- **AC-4**: Checking an object returns its size, or nothing when it does not exist. Deleting objects never throws; failures are logged by type only and leave orphans (spec 0001, unchanged).
- **AC-5**: `pnpm storage:check` runs a real round trip against the configured bucket and says plainly which step passed or failed: a browser style preflight for `PUT` with `content-type` and `cache-control` from `http://localhost:3000`, a signed upload of a tiny JPEG with the exact signed headers, a size check, a signed read that returns the same bytes, a delete, and a check that it is gone. It exits with a non zero code on any failure. It never prints keys, signed links or the secret.
- **AC-6**: From `localhost`, a photo picked on New Moment reaches "Ready" and shows on the Moment page, and a refused or failed upload shows the existing plain messages (spec 0006 AC-13 to AC-15).
- **AC-7**: All existing tests still pass, with the storage module and its mocks renamed. No behavior of spec 0006 changes.

## Options considered

### Option 1: Backblaze B2 with neutral `S3_*` settings

Use B2's S3 compatible API. 10 GB of storage is free, with free downloads up to about three times what is stored. Settings are neutral, so the store can be swapped later.

**Pros**:
- 10 GB is the most generous free allowance of the candidates, and photos are shrunk to under 5 MB.
- Presigned PUT and GET are supported, and CORS is set in the dashboard.
- Almost no code change: endpoint, region and keys.
- No inactivity pause was found in the research (unverified).

**Cons**:
- The card rule at signup could not be confirmed from official pages. You check it when you sign up.
- Signed `content-length` and `cache-control` on a browser PUT are unverified for B2, which is why the check script exists.
- B2 keeps older file versions unless a lifecycle rule says otherwise (unverified).

### Option 2: Supabase Storage

Use Supabase's S3 compatible endpoint. 1 GB free, 50 MB per upload.

**Pros**:
- Presigned URLs are documented as supported.
- No card was stated as needed (unconfirmed).

**Cons**:
- Only 1 GB, so a few hundred photos fill it.
- A free project pauses after about a week of low activity, and storage is unavailable while it is paused.
- The S3 endpoint does not implement bucket CORS calls, so browser upload rules are unclear.

### Option 3: Tigris

An S3 compatible store advertising 5 GB free and no download fees.

**Pros**:
- Free tier and no egress fees advertised.

**Cons**:
- Limits, CORS and the card rule could not be verified. It is the newest of the candidates.

### Option 4: Stay on Cloudflare R2

**Pros**:
- Already built and tested, 10 GB free, free downloads, clear CORS documentation.

**Cons**:
- Appears to need a payment method on file, which is the thing to avoid.

## Decision

**Chosen option**: Option 1: Backblaze B2 with neutral `S3_*` settings

Replace `src/lib/r2.ts` with a provider neutral `src/lib/storage.ts` that reads an S3 endpoint, region, bucket and keys from settings, point it at Backblaze B2, and add a `pnpm storage:check` round trip so the choice is proven rather than assumed.

**Implementation skills**: none beyond the project's own conventions (`src/lib/data/AGENTS.md`).

## Rationale

The goal that forced this decision is "free, no payment method". R2 fails that goal on its own documentation, and Supabase's pause after a quiet week would silently hide every photo in an app a family opens now and then. B2 has the largest free allowance that fits, uses the same signed link flow, and needs only an endpoint, a region and keys, so the strangler is trivial: swap the module behind the same functions. The engineer chose B2 and neutral names; the neutral names mean this decision costs nothing to reverse.

The biggest uncertainty is not cost but compatibility: whether B2 honours the signed content length, content type and cache control headers on a browser PUT, and how its CORS rule accepts them. Rather than guess, the spec makes proof a build task (AC-5) that runs before any photo flow is trusted. If it fails on a header, the fallback is the runner up (Tigris), and the neutral settings make that a values only change.

## Feature design

**Module**: `src/lib/storage.ts` replaces `src/lib/r2.ts`, with the same public functions (`objectSize`, `deleteObjects`, `signedPhotoUrl`, `signedUploadUrl`, `UPLOAD_CACHE_CONTROL`, `UPLOAD_LINK_SECONDS`). Importers change their import path only: `src/app/api/uploads/sign/route.ts`, `src/app/actions/moments.ts`, `src/app/(app)/moments/[id]/page.tsx`, `src/lib/data/keepsakes.ts`, `src/lib/data/moments.ts`, `src/lib/data/echoes.ts`, and the `vi.mock("@/lib/r2")` calls in tests. The old file and its test are removed in the same change (old and new must not coexist).

**Client setup**:
- `endpoint` is `S3_ENDPOINT` (for B2 it looks like `https://s3.<region>.backblazeb2.com`), `region` is `S3_REGION` (a real region name such as `us-west-004`, not `auto`), credentials from `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`.
- `forcePathStyle: true`, so the bucket name goes in the path and no store needs wildcard DNS or certificates (runner up: the default style, which B2 also supports).
- Keep `requestChecksumCalculation: "WHEN_REQUIRED"` and `responseChecksumValidation: "WHEN_REQUIRED"`. The AWS SDK's default checksum headers break signed browser uploads on non AWS stores (spec 0001; also reported as a general gotcha).
- The error for a missing setting names each missing variable and never prints a value.

**Check script**: `scripts/storage-check.ts`, run as `pnpm storage:check` (`tsx --env-file=.env.local`, like `db:indexes`). It imports `src/lib/storage.ts` where it can, so it tests the real signing code. Steps, each printed as pass or fail with a plain reason: (1) browser preflight: an `OPTIONS` request to the bucket with `Origin: http://localhost:3000`, `Access-Control-Request-Method: PUT` and the two request headers, expecting an allow response; (2) signed upload of a tiny JPEG with exactly the signed headers; (3) `objectSize` equals the bytes sent; (4) signed read returns the same bytes; (5) `deleteObjects`; (6) `objectSize` is now nothing. It uses a key under `moments/storage-check/` and cleans up even when a step fails. It never logs keys, signed links or the secret.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Any storage call | endpoint, region, bucket, keys | the five `S3_*` settings, read once per process |
| Upload link | exact size and signed headers | the sign route's validated `size` input (spec 0006); header names fixed in `storage.ts` |
| Read link | stable per day, 48 hours | `signingDate` at the start of the UTC day (spec 0006, unchanged) |
| Check script | bucket and credentials | the same `S3_*` settings from `.env.local` |
| Check script | CORS origin tested | fixed `http://localhost:3000` |

**Key invariants**:
- The bucket is private. No public URL is ever enabled. Photos reach a browser only through signed links made after the access check (spec 0006).
- Every key still begins with `moments/<id>/` (spec 0002 AC-17). The check script uses its own `moments/storage-check/` prefix, which no Moment can own.
- No `R2_` or provider name appears in app code. Only the setup notes name Backblaze.

**Security model**:
- The application key is limited to the one bucket and to listing, reading, writing and deleting files. It is never given to the browser, only signed links are.
- Secrets live in `.env.local` and Vercel settings, never in the repo, logs or error messages.
- CORS allows only the `PUT` operation from the listed origins, with the `content-type` and `cache-control` headers. Add the production address when deploying.
- No compliance regime applies beyond spec 0002.

**Setup (Backblaze B2, the first time)**:
1. Create a Backblaze account and a **private** bucket. Name it for Moments.
2. In the bucket's lifecycle settings choose "Keep only the last version of the file", so deleted photos do not linger as hidden old versions (unverified behavior, so check it).
3. Create an application key limited to that bucket, with list, read, write and delete rights. Copy the key id and the key itself (shown once).
4. Note the bucket's S3 endpoint and region from the bucket details page.
5. Put them in `.env.local` as `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
6. Add a CORS rule on the bucket: origin `http://localhost:3000`, the S3 `PUT` operation, headers `content-type` and `cache-control`.
7. Run `pnpm storage:check`. Fix whatever step fails, then restart `pnpm dev`.

**Configuration required**:
- `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`: the storage store. Replace the four `R2_*` lines in `.env.example` and `.env.local`, and add the same names in Vercel before deploying.

**Critical test scenarios** (each maps to an acceptance criterion):
- Unit: with each of the five settings unset in turn, the first call throws an error that names it, verifies **AC-1**
- Unit: an upload link lists `content-length`, `content-type` and `cache-control` as signed headers, and carries the endpoint, bucket path and region of the settings, verifies **AC-2**
- Unit: `signedPhotoUrl` returns the same link twice in one UTC day, verifies **AC-3**
- Unit: `objectSize` returns nothing for a missing object; `deleteObjects` swallows a failure, verifies **AC-4**
- Search: no `R2_` or `r2` word remains in `src`, `scripts`, `.env.example` or `package.json`, verifies **AC-1**
- Command: `pnpm storage:check` passes against the real bucket and fails with a named step when the CORS rule is removed or a key is wrong, verifies **AC-5**
- Manual: pick a photo on `/new` from `localhost`, see Ready, share, and see it on the Moment page, verifies **AC-6**
- Regression: the full test suite and the sign route tests, verifies **AC-7**

## Migration plan

**Strategy**: no migration needed. R2 was never configured, so no photo exists to move. The change is a module swap behind unchanged function names.
**Phases**:
1. Swap the module, the settings names and the tests. Typecheck, lint and tests pass without a real bucket (storage is mocked).
2. Set up the Backblaze bucket, run `pnpm storage:check`, then test a real photo from the browser.
**Rollback**: revert the commit. Nothing was stored, so nothing is stranded.
**Risks**: B2 may refuse a signed header or a CORS rule, which the check script reveals before any user is affected. Old file versions on B2 could use hidden space until the lifecycle rule is set. The free tier might ask for a card at signup, which would make the fallback (Tigris) the next try.

## Build plan

Approach: **Skateboard** (project default, `AGENTS.md`). Slice 1 is the whole swap with mocked storage, then the proof against a real bucket.

1. [x] Create `src/lib/storage.ts` from `src/lib/r2.ts` with the `S3_*` settings, `endpoint`, `region` and `forcePathStyle`, a missing setting error naming the variables, and no R2 words; move `r2.test.ts` to `storage.test.ts` and extend it for the settings; update all importers and `vi.mock` paths; delete `src/lib/r2.ts` and `src/lib/r2.test.ts`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-7**
2. [x] Rename the settings in `.env.example` with a short comment for each, change the R2 wording in comments (`photo.tsx`, `moment-card.tsx`, `keepsake.ts`, `echoes.ts`) and in `AGENTS.md` and `src/lib/data/AGENTS.md`, satisfies **AC-1**
3. [x] Add `scripts/storage-check.ts` and the `storage:check` script in `package.json`, satisfies **AC-5**
4. [x] You set up the bucket and settings (Setup above). Run `pnpm storage:check`, then the browser check on `/new`; if a step fails on a header or CORS, record it and route back to `/architect` for the fallback, satisfies **AC-5**, **AC-6**
5. [ ] Update the other specs and the scope as listed in Follow-up, satisfies **AC-7**

## Consequences

**Positive**:
- The app can run with no payment method on file.
- 10 GB of photo storage, plenty for a family at under 5 MB a photo.
- Changing provider later is a values only change.

**Negative / tradeoffs**:
- The free tier and card rule are not confirmed. A card at signup would undo the main benefit.
- B2's handling of the signed headers and its CORS rule is unverified until the check script runs.
- Backblaze keeps old file versions unless the lifecycle rule is set, which could quietly use space.
- Free downloads are limited to about three times the stored data per month. A very busy month could pass it (the overage is cents per GB, but it is a charge).
- You manage one more account and one more set of secrets.

**Neutral**:
- Photos are still private, still reached only through signed links, and still uploaded straight from the browser.
- The upload and read behavior seen by people does not change.

## Follow-up

- [ ] Confirm at signup that Backblaze does not ask for a card for the free 10 GB. If it does, try Tigris next (a values only change plus a re run of `pnpm storage:check`).
- [ ] Check whether S3 `DeleteObjects` on B2 hides or removes the file, and set the lifecycle rule "Keep only the last version of the file" so no hidden versions pile up.
- [ ] Add the production origin to the bucket CORS rule when deploying to Vercel, and add the five `S3_*` names in the Vercel project settings.
- [ ] Update spec 0001: add a note under its storage rows saying they are amended by this spec.
- [ ] Update spec 0006: its "Configuration required" and "Follow-up" mention the R2 variables and the R2 CORS rule; point them to this spec.
- [ ] Update `AGENTS.md` (root): the stack line "Cloudflare R2 for photos" and the rule "signed R2 URLs only" should say S3 compatible storage (Backblaze B2). `/sync` can do this after the build.
- [ ] Update `docs/scope/scope.md` feature 5 text if it names R2.
- [ ] Add this change to the scope as a small feature, or run `/develop` from this spec directly (no scope row links it yet).

## References

**Project sources**:
- `src/lib/r2.ts` and `src/lib/r2.test.ts`, the current storage module and its signed header tests
- Spec 0001 (stack, the R2 rows being amended) and spec 0006 (upload and read rules that must not change)
- `AGENTS.md`, the "Photos stay private" rule

**Practices & standards**:
- Strangler pattern: swap the module behind unchanged function names
- Smoke test before trust: prove a new external dependency with a real round trip before building on it
- Least privilege keys: one application key limited to one bucket

**Links** (web verified by a fetch on 2026-11-09):
- Backblaze B2 pricing: https://www.backblaze.com/cloud-storage/pricing
- Backblaze B2 S3 compatible API: https://www.backblaze.com/docs/cloud-storage-s3-compatible-api
- Supabase pricing: https://supabase.com/pricing
- Supabase Storage S3 compatibility: https://supabase.com/docs/guides/storage/s3/compatibility
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Cloudflare R2 get started: https://developers.cloudflare.com/r2/get-started/
- Cloudflare R2 CORS: https://developers.cloudflare.com/r2/buckets/cors/
