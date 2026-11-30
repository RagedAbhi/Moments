# 0025. Legal holds and authority requests

**Date**: 2026-11-26
**Status**: Accepted

## Summary

When police, a court or another authority asks about something, the admin records the request, places a legal hold on the deleted Moments, Echoes or deleted account it concerns, and can later release the hold, extend any purge date, or download an export of what was kept. A held item can never be purged, and a hold changes nothing that any person sees. Every step needs a written reason where it changes something and leaves a line in the audit trail first. This adds two small collections (requests and holds) and the screens in the admin console, and it gives feature 35 (the purge job) one clear question to ask before it erases anything: is this held?

## Requirements

**User stories**:
- As the owner, I want to write down who asked, their reference number, when and what, so that I can always explain why something was kept.
- As the owner, I want to place a hold on deleted items or a deleted account under a request, so that no purge can erase what an authority asked about.
- As the owner, I want to release a hold with a reason and have a safe grace period before the item can be erased, so that a release never causes an instant loss.
- As the owner, I want to push any purge date later with a reason, so that I can keep things for the legal period.
- As the owner, I want to download an exact, fingerprinted copy of an item or of everything under one request, so that I can hand it over and prove it was not changed.
- As a person using Moments, I want nothing about a hold or request to show on my screens, so that an authority's wish for silence is respected.

**Acceptance criteria**:
- **AC-1**: The admin can record an authority request with a reference (1 to 80 characters), the authority and contact (1 to 200), the date received (a day, not in the future) and a summary (1 to 1000). It is saved as `open` with the admin and time, and one `request.recorded` audit line is written first. No typed text goes into the line.
- **AC-2**: Requests cannot be edited. The admin can add dated notes (1 to 1000 characters, up to 50 per request) to an open or closed request. Each note keeps the admin and time and writes one `request.noted` line.
- **AC-3**: The admin can place a hold on a deleted Moment or Echo that is in the archive (active archive row) under an open request, with a reason of 1 to 500 characters. `hold.placed` is written first, and no line means no hold. The same request cannot hold the same target twice at once, a request holds at most 100 targets, and a closed request takes no new holds. The cap of 100 counts every hold ever placed on the request, active or released. Placing a hold also raises the purge date of the held rows (the archive row, or the `User` row and every archive row of that deletion) to at least now plus 30 days, each with an extension entry "Hold placed", so a purge that already read its list cannot erase them. The target is given by the item's own id (the Moment or Echo id, not the archive id), or by username for an account. An Echo that was deleted together with its Moment has no archive row of its own: hold the Moment.
- **AC-4**: The admin can place a hold on a deleted account (its `deletedAt` is set). The hold keeps the account's `deletedBatchId` (every deleted account has one, so an account without it is refused), so one hold covers the account record and every archive row of that deletion (its Moments, Echoes and friendship rows).
- **AC-5**: An item is held while at least one active hold matches it: a Moment or Echo hold whose target is the item's `sourceId`, or an Echo archive row whose `momentId` is the `sourceId` of a held Moment (an Echo deleted on its own earlier stays protected with its Moment), or an account hold whose batch id equals the archive row's `batchId`, or an account hold for the deleted person's `User` row. Many requests may hold one item. The data layer exports one function pair for feature 35 (`isHeld` for one item and `heldTargets` for many; both take `{ kind, sourceId, batchId, momentId }` for an archive row, or `{ kind: "user", id }` for a `User` row) and a test shows a row past its `purgeAfter` is reported held while any hold is active and not held after the last release.
- **AC-6**: The admin can release a hold with a reason (1 to 500 characters). `hold.released` is written first. The hold stays on record as released with who, when and why. The purge date of the held active rows (the archive row, or the `User` row and every active archive row of that deletion, never a restored one) becomes the later of its current date and the release time plus 30 days. Each moved row gets an extension entry saying "Hold released" (the `User` row through the new `purgeExtensions` list), and a date never moves earlier.
- **AC-7**: A held Moment or Echo cannot be restored. A held deleted account cannot be restored by the admin either, until released; the admin check runs before the audit line is written. For the person, a held account behaves exactly like one whose 14 days are over: sign in does not offer Restore, and the restore itself throws `TOKEN_EXPIRED`, which the restore page already shows as its plain "gone" message. Nothing says a hold exists. A restore re-checks the hold just before it commits and rolls back if one appeared. A refusal changes no data.
- **AC-8**: The admin can extend a purge date from the item page with a new day and a note (1 to 500 characters). The typed day means 00:00 UTC and must be later (by day) than the current date and no more than 5 years from today. For an account, rows already later than the new day are left as they are, and the call is refused only when `User.purgeAfter` is already at or past it. For a Moment or Echo it uses `extendPurge`. For a deleted account one function moves `User.purgeAfter` and every active archive row of that deletion, each with an extension entry. One `retention.extended` line is written first per call.
- **AC-9**: A request can be closed only when none of its holds is active. Closing needs a note (kept as a note on the request) and writes `request.closed`. A closed request cannot be reopened (record a new one) and takes notes only.
- **AC-10**: The admin can download an export of one deleted Moment, Echo or account. It is one JSON file made by a Server Action. A Moment export holds the Moment and its Echoes with all text and dates, the author and Companions by id, username and display name, the photo records (key, size, width, height, caption, uploader; never the files), the deletion history (who, when, reason, type, note), every purge extension, and the newest 1000 audit lines whose target is the item (with a `truncated` flag). When the item was deleted, restored and deleted again, the history covers every archive row with that id and marks restored ones. An Echo export is the same for one Echo. An account export holds the account record (id, username, display name, email, joined, deleted, undo end, purge date), the same item export for each archive row of its deletion, and the audit lines whose target is the person's account (not every line that mentions them). A target already purged or missing is listed with `missing: true`.
- **AC-11**: The admin can download an export of one request. It holds the request (reference, authority, received day, summary; notes are left out), every hold on it, active or released (target, placed, released, reasons), and the item export of each held target (a gone target is shown with `missing: true`). All holds are read once at the start.
- **AC-12**: An export is a Server Action (`exportItemAction`, `exportRequestAction`) that returns `{ filename, json, sha256, bytes }`; the page saves the file and shows the fingerprint on screen. The file is built in memory with one converter (ObjectId to hex text, Date to ISO UTC, fixed key order, so the same data gives the same bytes). Its SHA 256 is computed over the exact UTF 8 bytes. A file over 3 MB is refused with a notice to export items one by one. Then the audit head is read, one `export.made` line is written (target the item, or the request for a request export; detail has the fingerprint, byte size and, for a request, the hold count), and only then is the result returned. If the line fails, nothing is returned. `auditHead` may be `null` on an empty log and the file allows that. The file name is `moments-export-<kind>-<id>-<UTC date>.json`. Nothing is stored on the server.
- **AC-13**: Every step that changes something (record, note, close, place, release, extend) writes its audit line first and stops if the line fails (`AUDIT_FAILED`). No line holds typed text apart from the admin's own reason words in the `reason` field. Request text, notes and contact details never go into the log.
- **AC-14**: Nothing a person sees changes because of a hold or a request: no screen, count, email, notification or error differs. The one place a hold could show is a held account inside its 14 day window, and AC-7 makes it behave exactly like an account whose window is over. A test compares the person facing answers.
- **AC-15**: The console shows: a Requests list (filter All, Open, Closed; search by reference or authority; 25 rows with a cursor), a new request form, and a request page with its notes, add note, held targets with Release, add a held target by item id and kind, Close, and Export. A deleted Moment, Echo or person page shows a Legal hold block (active and past holds with links to their requests, Place hold, Extend, Export). Lists and banners show a Held label, and the home page shows counts of open requests and held items.
- **AC-16**: Pressing a button twice, or acting on something already done (a hold already placed or released, a closed request, a note on nothing) says so in plain words and changes nothing. A bad id, date, cursor or over long text gives a short notice or the normal not found page, never an error page.
- **AC-17**: Every new screen works on a phone and a desktop with the same rules as spec 0024 AC-15: stacked rows that become columns from `md`, no sideways page scroll at 360 px, labelled controls and full keyboard use.

## Decision

**Chosen option**: Option 1: Two new collections (requests and holds) with an admin data module, and holds checked by one shared function.

Record requests as append only documents, record each hold as its own document tied to a request and a target, and make "is it held" one function that the purge job in feature 35 must call; put all of it in the admin console that spec 0024 built.

## Feature design

**Data model sketch**:

`AuthorityRequest` (new collection)
- `_id`
- `reference`: string, 1 to 80, required. Not unique (two authorities can use the same number).
- `authority`: string, 1 to 200, required. Name and contact in the admin's words.
- `receivedOn`: Date (a UTC day), required, not in the future.
- `summary`: string, 1 to 1000, required.
- `status`: `open` or `closed`, required, default `open`.
- `notes`: array of `{ at: Date, by: ObjectId (Admin), text: string 1 to 1000 }`, at most 50, appended only.
- `createdAt`, `createdBy` (Admin), `closedAt`, `closedBy` (Admin).
- Indexes: `{ status: 1, createdAt: -1, _id: -1 }`, `{ createdAt: -1, _id: -1 }`.

`LegalHold` (new collection)
- `_id`
- `requestId`: ObjectId of the `AuthorityRequest`, required.
- `targetKind`: `moment`, `echo` or `account`, required.
- `targetId`: ObjectId, required. For `moment` and `echo` the archive row's `sourceId`; for `account` the user id.
- `archiveId`: ObjectId of the held `DeletedItem` (moment, echo only).
- `batchId`: ObjectId, the `User.deletedBatchId` at the time (account only, required for an account hold).
- `reason`: string, 1 to 500, required. Why this target is held.
- `placedAt`, `placedBy` (Admin), required.
- `active`: boolean, true while held, unset on release.
- `releasedAt`, `releasedBy` (Admin), `releaseReason` (1 to 500).
- Indexes: `{ targetKind: 1, targetId: 1, active: 1 }`, unique partial `{ requestId: 1, targetKind: 1, targetId: 1 }` where `active` is true, `{ batchId: 1, active: 1 }` sparse, `{ requestId: 1, placedAt: -1 }`.

`User` gains one optional list `purgeExtensions` (the same entry shape as `DeletedItem.extensions`: at, by, note, from, to) so a moved account date has a record. `DeletedItem` and `AuditEvent` keep their shape. `AUDIT_KINDS` gains `request.recorded`, `request.noted`, `request.closed` (the other kinds are already reserved) and `AUDIT_TARGET_KINDS` gains `request`. The model enum follows the rules file. Adding values is safe: the chain hashes the kind text and the check ignores the enums. Line shapes: `request.*` lines target `{ request, id }` with no detail text; `recordRequest` makes the request `_id` first so the line can name it. `hold.placed` and `hold.released` target the item (`account` for an account hold) with `subjectIds` from the archive row and detail `request=<id> hold=<id>`. `export.made` targets the item, or the request. `request.closed` has no reason, and the closing note and every other note are never logged.

**State transitions**:
- Request: `open` → `closed` (needs all holds released and a note). No reopen.
- Hold: placed (`active`) → released. A released hold is never reactivated; place a new one.
- Item: deleted and unheld ⇄ deleted and held (any active hold). Held blocks restore and purge.

**API surface** (all under `/admin`, all start with `verifyAdmin`, actions also `assertGate`):

| Surface | Kind | Key inputs | Key outputs | Key errors |
|---|---|---|---|---|
| `/admin/requests` | page | `status`, `q`, `after` | 25 rows, next cursor, notice | notice only |
| `/admin/requests/new` | page | none | the record form | none |
| `/admin/requests/[id]` | page | request id | request, notes, holds, forms | not found |
| `recordRequestAction` | Server Action | reference, authority, receivedOn, summary | back to the new request page | `INVALID_INPUT` |
| `addRequestNoteAction` | Server Action | requestId, text | note added | `INVALID_INPUT`, `NOT_FOUND`, `LIMIT_REACHED` |
| `closeRequestAction` | Server Action | requestId, note (not counted in the 50 note cap) | request closed | `HOLDS_ACTIVE`, `ALREADY_DONE`, `INVALID_INPUT` |
| `placeHoldAction` | Server Action | requestId, targetKind, targetId (item id) or username for an account, reason | hold placed | `ALREADY_DONE`, `NOT_FOUND`, `LIMIT_REACHED`, `AUDIT_FAILED` |
| `releaseHoldAction` | Server Action | holdId, reason | hold released, dates moved | `ALREADY_DONE`, `INVALID_INPUT`, `AUDIT_FAILED` |
| `extendPurgeAction` | Server Action | kind, targetId, newDate, note | date moved | `INVALID_DATE`, `INVALID_INPUT`, `NOT_FOUND` |
| `exportItemAction` | Server Action | kind, targetId | `{ filename, json, sha256, bytes }` | `NOT_FOUND`, `TOO_LARGE`, `AUDIT_FAILED` |
| `exportRequestAction` | Server Action | requestId | `{ filename, json, sha256, bytes }` | `NOT_FOUND`, `TOO_LARGE`, `AUDIT_FAILED` |

Exports are Server Actions, not routes, so the admin gate and session check run exactly as for every other change, a prefetch can never write an audit line, and the fingerprint comes back to the page instead of hiding in a header.

**Data module** `src/lib/data/legal-holds.ts` (starts with `import "server-only"`; every function takes the admin `Actor` and calls `requireAdminOnly` from `admin-console.ts`): `recordRequest`, `addRequestNote`, `closeRequest`, `listRequests`, `getRequest`, `placeHold`, `releaseHold`, `holdsFor(kind, id)`, `isHeld(kind, sourceId, batchId?)`, `heldTargets(rows)`, `extendItem`, `extendAccount`, `exportItem`, `exportRequest`. `isHeld` and `heldTargets` need no actor (feature 35 calls them as the system; they return only a yes or no per input); everything else is admin only.

**Held rule** (one place): a `DeletedItem` row is held when an active hold has `(targetKind, targetId)` equal to `(row.kind, row.sourceId)` for `moment` or `echo`, or an active `account` hold has `batchId` equal to `row.batchId`, or an Echo archive row has a `momentId` that is the `sourceId` of a held Moment. A `User` row is held when an active `account` hold has `targetId` equal to its id. `isHeld` reads only `LegalHold`, so the purge job's check cannot be bypassed by a stale flag on another collection.

**Account hold and extend**: `placeHold` for an account looks the person up by username, stores `User.deletedBatchId` and the user id, and refuses a person who is not deleted, whose `User` row is gone, or who has no batch id. `extendAccount` moves `User.purgeAfter` (recording an entry in `User.purgeExtensions`) and every active `DeletedItem` with that `batchId`, appending one extension entry per row, under a single `retention.extended` line. Rows already purged are skipped and the call says how many moved.

**Release**: sets `active` unset with `releasedAt`, `releasedBy`, `releaseReason` conditionally on `active: true` (a double press changes nothing), then for the held rows sets `purgeAfter` to `max(purgeAfter, releasedAt + 30 days)` conditionally on being earlier, appending an extension entry "Hold released".

**Restore guards**: `restoreDeleted` and `restoreAccountAsAdmin` call `isHeld` first (for the account, before its audit line) and throw `NOT_RESTORABLE` with "Under legal hold. Release it first." The person's `restoreAccount` throws `TOKEN_EXPIRED`, the error an expired restore already throws, and the sign in step (`users.ts`) treats a held account like one past its 14 days. Every restore path re-checks `isHeld` just before it commits (before `markRestored`, or the last `User` update), and rolls back if a hold appeared. `placeHold` inserts the hold and then reads the target again, and undoes the hold if the target was restored meanwhile.

**Export shape** (one JSON object, keys in a fixed order, dates as ISO UTC strings):
`{ exportVersion: 1, madeAt, madeBy (admin username), kind, request?, items: [...], auditHead: { seq, hash } | null }`, made by one converter. A friendship archive row appears inside an account export as `{ kind: "friendship", id, archiveId, deletedAt, purgeAfter, otherPersonId }`. The audit head lets a reader tie the file to the log. The fingerprint is not inside the file; it is over the exact bytes and lives in the header and the log line.

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Record request | admin identity, created time | `verifyAdmin()`, server clock |
| Record request | reference, authority, received day, summary | form fields (validated) |
| Add note | admin, time | `verifyAdmin()`, server clock |
| Place hold | `archiveId`, owner, `subjectIds` | the active `DeletedItem` found by `kind` and `sourceId` |
| Place hold (account) | `batchId`, deleted state | `User.deletedBatchId`, `User.deletedAt` |
| Place hold | request must be open | `AuthorityRequest.status` |
| Release | new purge date | `max(row.purgeAfter, now + 30 days)`, constant `HOLD_RELEASE_GRACE_DAYS` in `hold-rules.ts` |
| Extend | the 5 year ceiling | `now + 5 years`, constant `EXTEND_MAX_YEARS` in `hold-rules.ts` |
| Extend (account) | rows to move | `User.purgeAfter` and active `DeletedItem` rows with that `batchId`,  (friendship rows carry the batch id too) |
| Held label in lists | held or not | `heldTargets(rows)` on the page's rows only |
| Home counts | open requests, held items | `AuthorityRequest.countDocuments({status:"open"})`, distinct targets of active holds |
| Item export | people, text, dates, photos records | `DeletedItem.snapshot` and `User` lookups; photo files are not read |
| Item export | deletion history | `DeletedItem.deletedBy`, `reason`, `adminReasonType`, `reasonNote`, `extensions` |
| Item export | audit lines | `AuditEvent` with `target.id` equal to the item (the person's account for an account export), newest 1000, `truncated` flag |
| Export | `madeBy` | `Admin.username` of `verifyAdmin()` |
| Export | `auditHead` | `auditHead()` in `audit.ts`, read before the `export.made` line; `null` on an empty log |
| Extend | the typed day as a date | 00:00 UTC of the day, compared by day with the current date |
| Place hold | account target | the username typed, looked up among all accounts; `deletedBatchId` from the `User` row |
| Place hold, release | rows raised or moved | active archive rows by `sourceId` or `batchId`, and the `User` row for an account; never restored rows |
| Hold cap | holds on a request | count of every `LegalHold` with that `requestId`, active or released |
| Request search | match rule | case insensitive contains on `reference` and `authority`, text escaped, cut at 64 characters |
| Export | fingerprint, size | SHA 256 and length of the serialized bytes |
| Request export | notes | left out on purpose |

**Key invariants**:
- An item with an active hold is never reported purgeable, and `isHeld` reads only active `LegalHold` rows.
- Holds, notes and the request fields are never edited or deleted by the app. A hold changes only by being released.
- No audit line holds typed text except the admin's reason words, and no person facing code path reads `LegalHold` or `AuthorityRequest` (a walk test checks).
- The 30 day grace and the 5 year ceiling are constants, not environment variables.
- Feature 35 may erase a row only with a condition that includes `purgeAfter <= now` at the moment of the delete, and only after `isHeld` says no. Placing or releasing a hold changes `purgeAfter`, so a purge that read its list earlier erases nothing.
- A change writes its audit line first and stops if the line fails.

**Security model**:
- Admin only (spec 0022 session, proxy gate, `verifyAdmin`). Requests contain an authority's name, contact and a summary of what was asked, which can be sensitive and may be under a secrecy order. They are shown only to the admin, never logged, and never sent to people.
- The export reads private content and personal data (names, emails of a deleted account holder, private writing). It is a gated Server Action, audited, fingerprinted, capped at 3 MB and not stored. Compliance: India IT Rules 2021 rule 3(1)(g) and 3(1)(h), CERT In directions 2022, DPDP Rules 2025 rule 8(3). Have a lawyer confirm periods and the handling of requests under secrecy before opening Moments to more people.
- The person is never told. A held account behaves like one past its 14 days, at sign in and at restore.

**Configuration required**: none. `HOLD_RELEASE_GRACE_DAYS` (30), `EXTEND_MAX_YEARS` (5), `HOLDS_PER_REQUEST_MAX` (100), `NOTES_PER_REQUEST_MAX` (50), `EXPORT_MAX_BYTES` (3 MB), `EXPORT_AUDIT_LINES_MAX` (1000) and the text limits live in `src/lib/data/hold-rules.ts`.

**Critical test scenarios** (data tests on the in memory database; screens through `/check verify`):
- Happy path: record a request, hold a deleted Moment under it, see it Held, release it, see the purge date at least 30 days out, close the request, verifies **AC-1**, **AC-3**, **AC-5**, **AC-6**, **AC-9**.
- Held means safe: a row past `purgeAfter` is held while any hold is active and not held after the last release, with two requests on one item, verifies **AC-5**.
- Account hold: one hold covers the `User` row and every batch row, and one extend moves them all, verifies **AC-4**, **AC-8**.
- Restore guards: restore of a held Moment, Echo and account (admin) is refused and changes no data; a held person's sign in does not offer Restore and their restore fails with `TOKEN_EXPIRED`, exactly like an expired one; a hold placed between a restore's check and its commit makes it roll back, verifies **AC-7**, **AC-14**.
- Purge race: placing a hold on an item whose date has passed raises it by 30 days; a purge condition `purgeAfter <= now` then matches nothing, verifies **AC-3**, **AC-5**.
- Held Moment: its separately deleted Echoes are reported held, verifies **AC-5**.
- Failure case: a failing audit write stops record, note, close, place, release, extend and export, verifies **AC-13**, **AC-12**.
- Failure case: double place, double release, close with active holds, hold on a closed request, 101st hold, 51st note all refuse and change nothing, verifies **AC-3**, **AC-9**, **AC-16**.
- Auth/permission: a person or system actor gets `NOT_FOUND` from every admin function, and no person facing code path imports the hold or request models, verifies **AC-14**.
- Export: the returned fingerprint and the log line equal SHA 256 of the returned bytes, the same data gives the same bytes, a file over 3 MB is refused before any line is written; the file has no photo files, no request notes and no secrets; an Echo that was deleted on its own appears in its Moment export history, verifies **AC-10**, **AC-11**, **AC-12**.
- Bad input: invalid ids, future received date, 2000 character summary, past or 6 year extension date give a notice, verifies **AC-16**.

## Build plan

Approach is Skateboard (project default, `AGENTS.md`): the thinnest usable whole first, here "record a request, hold a deleted item under it, see it held, release it". Extend and export grow from there.

1. Shape: `AuthorityRequest` and `LegalHold` models and indexes, `User.purgeExtensions`, `hold-rules.ts` constants and limits, the new audit kinds and the `request` target kind, new error codes (`ALREADY_DONE`, `HOLDS_ACTIVE`, `LIMIT_REACHED`) with admin wording in `messages.ts`, satisfies **AC-1**, **AC-3**, **AC-13**
2. Requests data: `recordRequest`, `addRequestNote`, `closeRequest`, `listRequests`, `getRequest` with tests, satisfies **AC-1**, **AC-2**, **AC-9**, **AC-13**, **AC-16**
3. Holds data: `placeHold` (Moment, Echo, account), `releaseHold` with the 30 day move, `holdsFor`, `isHeld`, `heldTargets`, the restore guards in `restoreDeleted`, `restoreAccountAsAdmin` and `restoreAccount`, the sign in change in `users.ts`, the purge date raise on placing, with tests, satisfies **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-13**, **AC-14**, **AC-16**
4. First usable slice in the browser: nav link, `/admin/requests`, new request, request page with notes, close, place hold by id and release, the Legal hold block with Place and Release on deleted Moment and Echo pages, the Server Actions, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-6**, **AC-9**, **AC-15**, **AC-16**, **AC-17**
5. Extend and accounts: `extendItem` and `extendAccount` with the 5 year ceiling, the Extend form and the account hold block on a deleted person page, satisfies **AC-4**, **AC-8**, **AC-15**
6. Export: `exportItem`, `exportRequest`, the converter, the 3 MB cap, the two Server Actions that return the file and fingerprint, the save and fingerprint display on the page, audit line before return, with tests, satisfies **AC-10**, **AC-11**, **AC-12**, **AC-13**
7. [x] Finish: Held label in lists and banners (Moments, Echoes and People lists, and the Legal hold block on each detail page), home counts, the no person facing change walk test, the no typed text in the log test, `pnpm db:indexes` (run 2026-11-30), satisfies **AC-14**, **AC-15**. The phone width pass (AC-17) was skipped on purpose and stays with `/check verify`

## Consequences

**Positive**:
- A clear, defensible record of every request and every hold, with the audit trail covering each step.
- Feature 35 gets one question to ask (`isHeld`), read from one collection, so a purge cannot skip a hold by accident.
- A fingerprinted export you can prove unchanged, with no new library and nothing stored.
- No person ever sees or learns anything about a hold.

**Negative / tradeoffs**:
- A hold needs a recorded request first, so an urgent case costs a minute of typing.
- Only deleted items can be held. A live Moment cannot be held ahead of a delete, so the hold must be placed inside the retention window after the item is deleted (180 days by default).
- A held deleted account's own earlier individually deleted Moments are not covered by its batch; hold them one by one.
- Exports carry no photo files, so a request that needs the pictures needs a separate manual step from the bucket.
- Request notes are append only, so a typo stays visible next to its correction.
- Placing a hold pushes the purge date out by at least 30 days, even if you wanted it earlier; this is the price of a safe race with the purge job.
- A held person's sign in no longer offers Restore inside the 14 days, which is the one small change to the person's own flow.

**Neutral**:
- Holds are meaningful only once feature 35 exists; until then nothing erases anything, and the hold is a recorded intention that 35 must honour.
- Export files live with the admin; the log keeps only the fingerprint.

## Follow-up

- [ ] Feature 35 (scheduled purge) must call `isHeld` or `heldTargets` for every candidate, check again immediately before each erase, erase only with `purgeAfter <= now` in the delete condition, and never purge a held item, a held account, the rows of a held deletion batch, or the Echoes of a held Moment.
- [ ] Amend scope feature 34 to: holds on deleted Moments, Echoes and accounts, each under a recorded request; no notice to people; exports are item and request, JSON with a fingerprint; no photo files.
- [ ] Have an Indian lawyer confirm the 30 day release grace, the handling of requests under secrecy, and whether photo files should ever be handed over.
- [ ] Decide later whether a person level export and holds on live items are needed (both were left out on purpose).
- [ ] Update `src/lib/data/AGENTS.md` and the admin component notes once built (`/sync`).
- [ ] `/develop` should read the relevant guide in `node_modules/next/dist/docs/` for Server Actions before writing them, as `AGENTS.md` requires.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
