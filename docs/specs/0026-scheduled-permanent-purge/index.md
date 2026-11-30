# 0026. Scheduled permanent purge

**Date**: 2026-11-30
**Status**: In Progress

## Summary

Once a day a protected job erases for good what has sat in the deleted archive past its purge date and is not under a legal hold: the archive rows, the photo files (every stored version of them), and the personal parts of a deleted account. A dry run is the default, so nothing is erased until you set `PURGE_LIVE=1`. Each erase leaves a short line in the audit trail with no personal content, and a new admin page shows what ran and what would go next. You are told by email and by a banner if the job fails or stops running.

## Requirements

**User stories**:
- As the owner, I want things erased for good when their retention time is over, so that I keep my promise to people and to the law without remembering to do it.
- As the owner, I want a held item never to be erased, so that a legal request is never defeated by a timer.
- As the owner, I want to see what the job would erase before it is allowed to erase anything, so that a mistake cannot cost anyone their memories.
- As the owner, I want to know when the job fails or stops, so that the promise is not broken in silence.
- As a person who deleted something, I want it really gone after the retention time, including the photo files.

**Acceptance criteria**:
- **AC-1**: `GET /api/cron/purge` runs the job only when the request carries `Authorization: Bearer <CRON_SECRET>` (compared in constant time). A missing or wrong header gets 401 with no detail. When `CRON_SECRET` is not set the route gets 503 and runs nothing, so it is never open. A person's or an admin's session cookie opens nothing here. The proxy lets the route through without the sign in redirect. The route sets `dynamic = "force-dynamic"`, compares SHA-256 digests of the secret and the header with `timingSafeEqual`, and the response is `Cache-Control: no-store` and holds counts only, never ids or content. While one run is going the route answers 409 with `{ ok: false, status: "running" }`.
- **AC-2**: Only `PURGE_LIVE=1` erases. Any other value, or no value, is a dry run: it reads and counts, changes no row, no file and no account, and writes no claim marker. A dry run still writes one run record and one audit line (AC-11).
- **AC-3**: Only one run works at a time. A run that starts while another is `running` (started less than 15 minutes ago) does nothing and answers that one is already running. A `running` record older than 15 minutes is marked `failed` with the failure `stale` and the new run goes ahead.
- **AC-4**: An item is erased only when all of these hold at the moment of the erase: it is an archive row with `purgeAfter` on or before now; it is an ordinary item: it has no `batchId`, or its batch no longer belongs to a deleted account (a restored account leaves its rows as history copies that keep the `batchId`); only a row whose batch is owned by a `User` that still has `deletedAt` set goes with the account (AC-9); `isHeld` says no (spec 0025). A held item, or one whose date has not come, is never touched and is counted as skipped. Rows that were restored earlier (`restoredAt` set, `active` unset) are history copies and are erased on the same rule.
- **AC-5**: One run erases at most 100 archive rows and 10 accounts, oldest `purgeAfter` first. Rows of an account batch do not count against the item cap, only the account counts. What is left waits for the next run. `left` is the number of due rows and accounts not looked at (held ones may be included, as nothing is read for them). `skippedHeld` counts held rows among those looked at, and `notDue` counts accounts that wait because a batch row is not due.
- **AC-6**: Erasing one archive row goes in this order, and each step is safe to repeat: (1) the row is claimed with one conditional update that needs `purgeAfter <= now`, no `purgeStartedAt`, no live `restoringAt` (AC-7), and either `active: true` or `restoredAt` set, and sets `purgeStartedAt`; (2) only then `isHeld` is read, and if it says held the claim is taken off again with a conditional update (the row is counted as skipped); (3) every file is erased (AC-8); (4) the audit stub is written (AC-10) and its `seq` saved on the row as `stubSeq`; (5) the row is deleted with a condition on `purgeStartedAt` being set. If any step fails the row stays claimed and the next run resumes at step 3 for every claimed row, oldest first (a row with `stubSeq` skips step 4). Claiming before the hold check closes the gap in `placeHold`, which creates the hold before it raises `purgeAfter`: a hold made after the claim is undone by `placeHold` (AC-7), and a hold made before the claim is seen at step 2.
- **AC-7**: A claimed row (`purgeStartedAt` set) cannot be restored, held or extended, and a restore cannot start on a row the purge is about to claim. Restore (`restoreMomentRow`, the Echo version and the account versions) first takes its own guard with a conditional update that needs `active: true` and no `purgeStartedAt` and sets `restoringAt`, before it inserts anything; `markRestored` and the rollback path both remove `restoringAt`. A `restoringAt` older than 15 minutes is ignored by the purge. `placeHold` checks for `purgeStartedAt` after it raises the dates (next to its existing `stillThere` check) and, if the row is claimed, undoes the hold and refuses. `extendPurge`, `extendItem`, `extendAccount`, `raiseForHold` and `restoreAccountCore` all add "no `purgeStartedAt`" (and, for accounts, "no `purgedAt`") to their conditions. Every refusal says "This is being erased." and changes nothing.
- **AC-8**: Erasing files removes every key in the snapshot (the photo and its thumbnail), every stored version of each key and every delete marker, from the bucket. The listing uses the exact key (a prefix match can return other keys, so results are filtered on equality), follows both paging markers (`KeyMarker` and `VersionIdMarker`), and deletes each version and each delete marker by its `VersionId`. A listing or delete that fails or reports an error counts as a failure of that item (it stays claimed). A key that a live Keepsake still uses (the `Keepsake.key` unique index) is never erased. A restored history row erases no files.
- **AC-9**: A deleted account is erased only when `User.purgeAfter <= now`, `deletionDoneAt` is set, `isHeld` for the account says no, and every active archive row of its batch is also due, unheld and unclaimed (otherwise it waits and is counted as not yet due). Then, in order and each step safe to repeat: the `User` row is claimed (`purgeStartedAt`) and every active batch row too; all their files and the avatar files are erased; the stub is written; the batch rows (Moments, Echoes, friendships) are deleted; the person's received `Notification` rows, their `Invite` rows and `EmailToken` rows are deleted; also the unused `Invite` rows sent to the person's email address are deleted; last, the `User` row becomes a tombstone that keeps only `_id`, `createdAt`, `deletedAt` (readers and sign in filters depend on it) and the new `purgedAt`. Username, display name, password hash, email, email confirmed date, colour, emoji, avatar, session version, `lastSeenAt`, `undoUntil`, `pendingInviterId`, `deletedBatchId`, `deletionDoneAt`, `purgeAfter`, `purgeExtensions` (admin free text), `purgeStartedAt` and `stubSeq` are removed. The username and the email can be used again. A tombstone is refused by admin restore, hold and extend (`purgedAt` set), and `restoreAccountCore` never restores one. The person's likes stay as ids and read as Former member. Older avatar files are erased too when the key shape lets the build find them under the person's id (the build checks `rules.ts`); otherwise only the current ones go and the rest is a recorded limit. @mentions saved as text can point at a new owner of a reused username; that is accepted. Echoes the person wrote on other people's Moments stay and show as Former member (spec 0021 AC-9).
- **AC-10**: Each erased archive row and each erased account writes one `purge.done` line, written by the system actor, with the target kind and id, `detail` naming the rule (`retention_window` or `account_window`), the archive row's `_id` (a history row and an active row can share a `sourceId`) and the numbers of files and rows removed. A resumed erase finds `stubSeq` and never writes a second stub. It holds no title, text, name, username, email, filename or owner id, and no `subjectIds`. The line is written after the files are gone and before the row is deleted.
- **AC-11**: Every run, dry or live, writes one `PurgeRun` record (mode, status, started and finished times, counts, failure type). Status is `ok` when no item failed (a dry run is `ok` too), `partial` when at least one item failed, and `failed` when the run itself failed (it could not start, or threw) and one `purge.run` audit line with the mode and counts. An item that fails writes a `purge.failed` line with the target kind, id and the error type only.
- **AC-12**: A run that ends `failed` or `partial` emails every admin who has an address, at most once in 24 hours, with counts and a link to `/admin/purge` and nothing else. The admin home shows a notice when the last run is `failed` or `partial`, when the last run started more than 36 hours ago, or when there has never been a run. The notice and the mail never carry ids or content.
- **AC-13**: `/admin/purge` shows the mode in plain words (and says what turns erasing on), the last 14 runs, and a preview of up to 100 items and 10 accounts the next run would erase (kind, a link to its detail page when the row is active, plain text for a restored history copy or a tombstone, and the date it was due), the failure type of each failed run, plus the number held and the number still waiting. It has no button that erases, runs or edits. It calls `verifyAdmin` first (spec 0024 AC-1) and works on a phone as spec 0024 AC-15 describes.
- **AC-14**: The admin People list and person page show a tombstone as "Erased account" with its erase date, no actions, and never fail on the missing name, username or email.
- **AC-15**: The job never throws to its caller: one item failing does not stop the others, errors are logged by type only (never ids or content), and a run that cannot connect to the database answers 500 with `{ ok: false }`. No run record can be written then, so the 36 hour notice (AC-12) is the only signal. A run also stops claiming new work after 45 seconds (`PURGE.deadlineSeconds`), leaves the rest claimed or counted in `left`, and ends cleanly inside the 60 second limit (AC-6 resumes it).
- **AC-16**: Nothing a person sees changes before the purge date. After it, the only visible change is that a purged person's Echoes show Former member as before, and their username and email become free.

## Decision

**Chosen option**: Option 1: One daily Vercel Cron call to a protected route that does a capped, claim then erase pass in the data layer, dry by default.

A daily job on the existing app, with an env switch for live mode, a claim marker that makes each erase safe against holds and restores, deletion of every stored file version in code, and a tombstone for erased accounts.

**Implementation skills**: none installed for this area.

## Feature design

**Data model sketch**:

| Entity | Change | Fields |
|---|---|---|
| `PurgeRun` (new, `src/models/purge-run.ts`) | new collection | `startedAt` Date (req), `finishedAt` Date, `mode` `"dry"` or `"live"` (req), `status` `"running"`, `"ok"`, `"partial"` or `"failed"` (req), `counts` { `moments`, `echoes`, `friendships`, `accounts`, `restoredCopies`, `files`, `skippedHeld`, `notDue`, `left`, `failed` } numbers, `failure` String (error type only, max 80), `alertSentAt` Date, `expireAt` Date (start plus 400 days, TTL index) |
| `DeletedItem` | three optional fields | `purgeStartedAt` Date: the claim marker (AC-6); `stubSeq` Number: the audit line already written (AC-10); `restoringAt` Date: the restore guard (AC-7) |
| `User` | three optional fields, three rules change | `purgeStartedAt` Date, `stubSeq` Number, `purgedAt` Date. `username`, `displayName` and `passwordHash` stop being required when `purgedAt` is set. The `username` unique index becomes partial (`{ username: { $type: "string" } }`) so tombstones do not collide. The exported `UserDoc` type stays narrow (those three fields stay required in it) and a separate `TombstoneDoc` type describes a purged row, so typecheck in the rest of the app does not break |
| `AuditEvent` | two new kinds | `purge.run`, `purge.failed` (the kind `purge.done` is already reserved in `audit-rules.ts`) |

Indexes: `PurgeRun`: `{ startedAt: -1 }`, `{ status: 1 }` unique with partial filter `{ status: "running" }` (one running record at a time), `{ expireAt: 1 }` with `expireAfterSeconds: 0`. `DeletedItem`: `{ purgeStartedAt: 1 }` sparse, and `{ purgeAfter: 1, active: 1 }` for the candidate query. `User`: `{ purgeAfter: 1 }` partial on `{ deletedAt: { $exists: true } }` for the account lookup, and the changed `username` index.

**State transitions**:
- Archive row: active, unheld, not due → due → claimed (`purgeStartedAt`) → files erased → stub written → row deleted. A hold or a restore before the claim stops it; after the claim they are refused (AC-7).
- Account: deleted, in window → due → claimed with its batch → files erased → stub → batch rows and personal rows deleted → tombstone (`purgedAt`).
- Run: running → ok, partial (some items failed) or failed (the run itself failed).

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/cron/purge` | GET | `Authorization: Bearer` header | `{ ok, mode, status, counts }` | `CRON_SECRET` bearer | 401 wrong or missing, 503 no secret set, 409 already running |
| `/admin/purge` | page | none | last 14 runs, preview, mode text | `verifyAdmin` | redirect as other admin pages |

Data layer, in `src/lib/data/purge.ts` with constants in `src/lib/data/purge-rules.ts`: `runPurge(now)`, `previewPurge(actor)`, `lastPurgeRuns(actor, n)`, `purgeHealth(actor)` (for the home notice). Storage: `deleteAllVersions(keys)` in `src/lib/storage.ts`. Mail: `sendPurgeAlertEmail(to, counts)` in `src/lib/email.ts`.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Run | live or dry | `process.env.PURGE_LIVE === "1"` |
| Run | now | the server clock, read once at the start of the run |
| Candidate query | due date of a row | `DeletedItem.purgeAfter`, `User.purgeAfter` (spec 0021, moved by spec 0025) |
| Candidate query | held or not | `isHeld` and `heldTargets` in `hold-check.ts` (spec 0025) |
| Erase files | the keys | `snapshot.keepsakes[].key` and `.thumbKey` of each claimed row; `User.avatar.key` and `.thumbKey` for an account |
| Erase files | keys still in use | `Keepsake.key` (unique index) |
| Stub line | kind, id | the row's `kind` and `sourceId`, or the user's `_id` |
| Stub line | rule | a constant: `retention_window` (item) or `account_window` (account) |
| Stub line | files and rows removed | tallies from this erase |
| Run record | counts, mode, times | tallies and the clock of the run |
| Cap | 100 items, 10 accounts | `PURGE.itemCap`, `PURGE.accountCap` in `purge-rules.ts` |
| Alert | recipients | `Admin.email` of every admin that has one |
| Alert | "at most once in 24 hours" | the newest `PurgeRun.alertSentAt` |
| Home notice | "more than 36 hours" | `PURGE.missingRunHours` and the newest `PurgeRun.startedAt` |
| Preview | the items | the same candidate query as the run, with no claim |
| Tombstone date | `purgedAt` | the clock of the run |
| Run record | `status` | `ok`, `partial` or `failed` by the rule in AC-11 |
| Run record | `left`, `notDue`, `skippedHeld` | tallies of the candidate query and the hold check (AC-5) |
| Dry run | files that would go | a count of the snapshot keys, with no bucket listing |
| Run | deadline | `PURGE.deadlineSeconds` (45) in `purge-rules.ts`, measured from the run start |
| Resume | stub already written | `stubSeq` on the claimed row or user |
| Account path | which rows go with the account | rows whose `batchId` equals `deletedBatchId` of a `User` that still has `deletedAt` |
| 409 body | already running | `{ ok: false, status: "running" }` |

**Key invariants**:
- A row or account is erased only after a successful claim made with a condition that includes `purgeAfter <= now`, and only after `isHeld` said no. Placing or releasing a hold changes `purgeAfter`, so an older list erases nothing (spec 0025).
- A claimed row can be neither restored nor held, so a claim is a promise to finish.
- Every step is safe to repeat; a half finished erase is resumed, never left open.
- A key used by a live Keepsake is never erased.
- No audit stub, mail, notice or log line carries a title, text, name, username, email or filename.
- Dry mode changes nothing but its own run record and audit line.

**Security model**:
- The route takes only the bearer secret. It has no session, no cookie and no admin check, so the secret is the only way in. It runs nothing without `CRON_SECRET`, and it is never reachable from the browser as an action.
- The admin page is read only and sits behind `verifyAdmin`. The admin cannot start an erase from the console (an engineer decision: the schedule is the only trigger).
- Scope is India (IT Rules 2021, DPDP Rules 2025). The audit stubs and the run records are the accountability record that erasure happened on schedule. They hold no personal content.

**Configuration required**:
- `CRON_SECRET`: long random string, set in Vercel. Vercel Cron sends it as the bearer header.
- `PURGE_LIVE`: `1` turns erasing on. Leave it unset until the dry runs look right.
- `vercel.json` with one cron: `{ "path": "/api/cron/purge", "schedule": "0 21 * * *" }` (21:00 UTC, 02:30 Indian time; on Hobby it runs within the hour).
- B2 application key: the capabilities `listFiles` and `deleteFiles` (needed to list and erase file versions). `pnpm storage:check` gains a step that proves it.
- Route setting `export const maxDuration = 60`.

**Critical test scenarios** (data layer tests use the in memory database and a mocked storage module; the route is tested with a fake request):
- Happy path: a deleted Moment with two Echoes and three photos is past its date and unheld; a live run erases the row, all six keys (photo and thumbnail) and writes one stub with no personal text, verifies **AC-4**, **AC-6**, **AC-8**, **AC-10**.
- Dry run: the same data with `PURGE_LIVE` unset changes nothing, writes no claim, and still writes the run record and the `purge.run` line, verifies **AC-2**, **AC-11**.
- Held item: a held, overdue Moment survives and is counted as skipped; after release plus 30 days it goes, verifies **AC-4**.
- Hold race: a hold created after the due list was read and before the claim, and one created after the claim, each leave the item with its rows and files (the second one is undone by `placeHold` and refused), verifies **AC-6**, **AC-7**.
- Restore race: a restore that took its guard first stops the claim; a claim that landed first makes the restore refuse before it inserts anything, so no Moment points at erased photos, verifies **AC-7**.
- Restored account: after an account restore its history rows (with the old `batchId`) are erased as ordinary items on their dates, verifies **AC-4**.
- Resume: the stub is written and the row delete then fails; the next run writes no second stub and finishes the delete, verifies **AC-6**, **AC-10**.
- Deadline: with a very short deadline the run stops claiming, ends `ok` or `partial` cleanly and the rest waits, verifies **AC-15**.
- B2 listing: keys that share a prefix with an erased key are not erased; delete markers and old versions are, across more than one page, verifies **AC-8**.
- Claimed row: restore, hold and extend on a claimed row are refused and change nothing, verifies **AC-7**.
- Failure and resume: storage fails for one item; the run ends `partial`, the row stays claimed with its data, the others are erased, and the next run finishes the claimed one, verifies **AC-6**, **AC-8**, **AC-15**.
- Cap: 120 due rows and 12 due accounts erase 100 and 10 oldest first, and `left` says 22, verifies **AC-5**.
- Shared key: a restored history row past its date is erased without erasing a file a live Keepsake uses, verifies **AC-8**.
- Account: a due deleted account with Moments, Echoes, a friendship row, an avatar and an invite is erased to a tombstone; its Echoes on other people's Moments still read as Former member; the username can be registered again, verifies **AC-9**, **AC-16**.
- Account waits: a batch row that was extended keeps the account for another day, verifies **AC-9**.
- One at a time: a second run while one is `running` does nothing; a stale one is marked failed and replaced, verifies **AC-3**.
- Route auth: no header, wrong header, no `CRON_SECRET` set, an admin cookie alone, each get nothing and run nothing, verifies **AC-1**.
- Alert: a failed run sends one mail to each admin and a second failure within 24 hours sends none; the home notice shows for failed, partial, over 36 hours and never run, verifies **AC-12**.
- Tombstone in the console: the People list and person page render a tombstone, verifies **AC-14**.
- No personal text: a walk over the stub, run record, mail and notice shows no title, text, name, email or filename, verifies **AC-10**, **AC-12**.

## Build plan

Approach is Skateboard (project default, `AGENTS.md`): the thinnest usable whole first, here "a dry run you can see in the admin console". Live erasing is added on top of it, and the account erase and the alert come last.

1. [x] Shape: `purge-rules.ts` (`PURGE` constants), the `PurgeRun` model and indexes, `purgeStartedAt` on `DeletedItem` and `User`, `purgedAt` and the conditional required fields and the partial `username` index on `User`, the audit kinds `purge.run` and `purge.failed`, the error code `BEING_ERASED` with its wording in `messages.ts`, `stubSeq` and `restoringAt`, the narrow `UserDoc` and the new `TombstoneDoc` types, satisfies **AC-3**, **AC-6**, **AC-7**, **AC-9**, **AC-11**
2. [x] Storage: `deleteAllVersions` in `storage.ts` (list every version and delete marker of each key by exact key with both paging markers, delete each by `VersionId`, fail on any error) and the extra `pnpm storage:check` step, with a test on a mocked client, satisfies **AC-8**
3. [x] Dry run slice: the candidate finder (including the batch ownership rule of AC-4 and the 45 second deadline) for items and accounts (due, unheld, capped, oldest first), `runPurge` in dry mode, the run record, the one at a time guard and the `purge.run` line, with tests, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-11**, **AC-15**
4. [x] The route: `/api/cron/purge` with the bearer check (digest compare), `maxDuration`, `dynamic = "force-dynamic"`, `no-store`, the proxy exemption for `/api/cron` (in `src/lib/proxy-rules.ts` and the matcher in `src/proxy.ts`), `vercel.json`, `CRON_SECRET` in `.env.example`, with tests, satisfies **AC-1**, **AC-3**
5. [x] First usable slice in the browser: `/admin/purge` (mode, last 14 runs, the preview), the nav link, the home notice from `purgeHealth`, satisfies **AC-12** (notice), **AC-13**
6. [x] Live erase of archive rows: claim, hold check after the claim, files, stub with `stubSeq`, delete, resume of claimed rows, the restore guard (`restoringAt`) and the refusals in `restoreDeleted`, `restoreMomentRow`, `placeHold`, `extendPurge`, `extendItem` and `raiseForHold`, with tests including both races, satisfies **AC-4**, **AC-6**, **AC-7**, **AC-8**, **AC-10**, **AC-15**
7. [x] Live erase of accounts: the due check over the batch, the claim of the batch, avatar and batch files, the personal rows, the tombstone, the `purgedAt` and `purgeStartedAt` refusals in `restoreAccountAsAdmin`, `restoreAccountCore`, the account hold (`findTarget`) and `extendAccount`, and the People list and person page for a tombstone, with tests, satisfies **AC-9**, **AC-14**, **AC-16**
8. [x] Failure alert: `sendPurgeAlertEmail`, the once in 24 hours rule, with tests, satisfies **AC-12**
9. [ ] Finish: the no personal text walk test, build the partial `username` index under a new name first and drop the old one only after it exists (so uniqueness is never unchecked), then `pnpm db:indexes`, set `CRON_SECRET`, deploy, watch several dry runs on `/admin/purge`, then set `PURGE_LIVE=1`, and a short `src/lib/data/AGENTS.md` note, satisfies **AC-10**, **AC-12**

## Consequences

**Positive**:
- The 180 day promise is kept by a machine, not by memory, and a held item can never be erased by the timer.
- Dry by default and a daily cap mean a mistake costs at most one capped day, and you see it first.
- Files are erased in every stored version, so a photo is really gone, not hidden.
- The audit trail proves each erase happened, with nothing personal in it.

**Negative / tradeoffs**:
- Atlas M0 keeps no backups, so there is nothing to scrub there today. If you move to a paid tier, its snapshots will hold purged data until they age out. Set the snapshot retention to 35 days or less, and tell people in the privacy notice. This is recorded as a follow up, not solved here.
- Erased photos cannot be recovered by anyone, including you. A wrong date, or a missing hold, is permanent after the run.
- A tombstone row stays for every erased account (only its id and two dates). It is needed so old Echoes, likes and audit lines still resolve to Former member.
- Old audit lines that name the item or owner (the delete line, any admin lines) stay until their own 365 day expiry. They carry ids and short reasons, never content.
- Words a purged person wrote on other people's Moments stay (spec 0021 AC-9). Only their account, files and archive go.
- Vercel Cron on Hobby runs once a day at a time within the hour, and a missed run is only noticed by the 36 hour banner (a job that did not run cannot send mail).
- The admin cannot run the job by hand. Waiting for the schedule is the price of there being one trigger to secure.

**Neutral**:
- The `username` unique index changes to a partial index, built under a new name before the old one is dropped.
- Vercel Cron does not retry a failed call, so a missed day is only seen through the 36 hour notice, and the next run picks up whatever is due and claimed.
- Restored history copies in the archive are now erased at their original date, which shortens what spec 0025's export can show about an old, restored deletion.
- Pending sign ups (spec 0017) already erase themselves and are not part of this job.

## Follow-up

- [ ] Before a paid Atlas tier: set backup retention to 35 days or less and add a line to the privacy notice about backups.
- [ ] Decide the notice wording for people: how long deleted things are kept and when files are erased (a product and legal question already open in the scope).
- [ ] Confirm the B2 application key has `listFiles` and `deleteFiles`, then run `pnpm storage:check`.
- [ ] `/develop` should read the relevant guide in `node_modules/next/dist/docs/` for route handlers, `maxDuration` and caching before writing the route, as `AGENTS.md` requires.
- [ ] Add the purge notes (the claim rule and the tombstone) to `src/lib/data/AGENTS.md` once built; `/sync` can pick it up.
- [ ] Spec 0025 says feature 35 calls `isHeld`; update its Follow up line to point here when this ships.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
