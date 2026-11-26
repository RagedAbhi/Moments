# 0024. Admin console

**Date**: 2026-11-26
**Status**: In Progress

## Summary

The admin area gets its working screens: a home page with counts and the items closest to being erased, then searchable lists of people, Moments and Echoes, each with a detail page. Deleted things sit in the same lists with a Deleted label, who deleted them and the days left. The admin can delete a live Moment or Echo, or restore a deleted one, always with a written reason. Nothing in the console can change anyone's words or photos. It is built as plain server rendered pages on top of the data functions from specs 0021 to 0023, with no new service and no new collection.

## Requirements

**User stories**:
- As the owner, I want to find any person, Moment or Echo, live or deleted, in a few taps, so that I can answer a report or a lawful request.
- As the owner, I want to open one item and see everything about it and its history, so that I can judge what happened.
- As the owner, I want to delete or restore a Moment or Echo with a reason, so that harm is stopped fast and mistakes can be undone.
- As the owner, I want to see what will be erased soon, so that nothing is lost by surprise.
- As the owner, I want the console to be unable to change anyone's writing or photos, so that I can never be accused of editing evidence.

**Acceptance criteria**:
- **AC-1**: Every console page under `/admin/*` and every console Server Action first calls `verifyAdmin` (pages) or `assertGate` and `verifyAdmin` (actions). The one exception is `/admin` itself, which keeps spec 0022's `findAdminSession` branch (sign in form when there is no session) and shows the home blocks only with a live session; calling `verifyAdmin` there would redirect to itself. A visitor with no admin session gets what spec 0022 gives them. A normal user session sees nothing from the console.
- **AC-2**: The home page shows these counts, read when the page opens: people (not deleted, `pendingUntil` absent), deleted people, live Moments, live Echoes, open invites (not used, not cancelled, not expired), and deleted Moments and Echoes still held. Under "Close to purge" it lists up to 10 items (deleted Moments, Echoes and accounts; archive rows with a `batchId` are left out so an account shows once, through `User.purgeAfter`) with a purge date inside the next 30 days, soonest first, each linking to its detail page. The existing sign in events block from spec 0022 stays.
- **AC-3**: **People** list: search by username, display name or email (one box); filter All, Live, Deleted (default All); 25 rows, newest account first; "Load more" with a cursor. Accounts still waiting for email confirmation (`pendingUntil` present) are not listed, here or in the counts. A deleted person shows a Deleted label and the days left before purge.
- **AC-4**: **Moments** list: filters are author username, from and to date, All, Live, Deleted (default All), and exact id. 25 rows, "Load more" with a cursor. Only active archive rows count (`active: true`; restored rows are live again) and `friendship` rows are never listed. The author filter looks the username up among all accounts, deleted ones included (archived items belong to them); an unknown name gives a notice. Dates are `YYYY-MM-DD`, whole UTC days, `to` inclusive (reuse `dayStart` from `audit.ts`). The exact id filter matches `_id` on live rows and `sourceId` on archive rows. Live and deleted rows share one list ordered by "when it last changed": made time for a live Moment, deleted time for a deleted one. A row shows the title (or the first 60 characters of the story), the author, that time, and a Live or Deleted label. A deleted row also shows who deleted it, the reason in words (a label map in `admin-rules.ts` covers `author_delete`, `moment_author_removed_echo`, `account_deleted` and `admin` plus its type) and the days left.
- **AC-5**: **Echoes** list: same filters, order and paging as AC-4. A row shows the first 60 characters of the text, the author, the Moment it belongs to, and the same labels. An Echo that was deleted together with its whole Moment is not a row of its own; it appears on that Moment's detail page.
- **AC-6**: **Person detail** shows display name, username, email and whether it is confirmed, joined date, last seen date, status (live or deleted, with deleted date, undo end and purge date), counts (live Moments written, Echoes written, Circle size, and invites sent labelled "until 30 days after expiry", because the database removes older invites), and the 10 newest sign in and failed sign in lines for that person (time and result only, no address, no device). It links to the person's Moments and Echoes lists and to the audit log filtered to the person. It never shows a password hash, session value, token or code.
- **AC-7**: **Moment detail** (live or deleted) shows title, story, event date, place, made time, author, Companions, counts of pending tags and pending invites, like count, every Echo with its author and text, and every photo, plus the newest 20 audit lines for the item with a link to the full log. For a deleted Moment the Echoes and photos come from the archive snapshot. Opening a deleted Moment writes one `admin.viewed` line through `getDeleted` (spec 0023 AC-7, fail closed). Opening a live Moment writes no line. Echoes deleted on their own before the Moment was deleted are not in its snapshot, so the page also lists the active Echo archive rows with that `momentId`, each linking to its Echo page.
- **AC-8**: **Echo detail** (live, or deleted as its own archive row) shows text, author, the Moment it sits on (a link), mentions, made time, its photos, and the newest 20 audit lines for the item. The deleted case follows the same `admin.viewed` rule as AC-7. An Echo that was deleted together with its Moment has no archive row of its own; its id redirects to the Moment page whose snapshot holds it (found by `snapshot.echoes._id`), so audit links to it still work.
- **AC-9**: Photos appear on the detail page straight away. Each image and its full size link use a private signed link made on the server after the admin check, valid 15 minutes. No public address is ever used, and console responses are not cached. Opening a photo writes no extra audit line.
- **AC-10**: **Delete** is offered on a live Moment or Echo. It needs a reason type (Reported, Illegal or unsafe, Legal request, Spam, Other) and a written note of 1 to 500 characters. It uses the existing archive (`archiveMoment` or `archiveEcho`) with reason `admin`, so the item vanishes from every person's screens at once and is held for the normal 180 days. One `content.deleted` audit line carries the admin, the type and the note as its reason. An empty note, an unknown type or a failing audit write deletes nothing. The author is not told. `adminDelete` first looks for an active archive row for the item (`kind`, `sourceId`, `active: true`) and, if one exists, throws `ALREADY_DELETED` without calling the archive (`archiveMoment` and `archiveEcho` return `true` for an existing row, so they cannot tell the console). Two truly simultaneous deletes may leave two `content.deleted` lines and one archive row; that is accepted.
- **AC-11**: **Restore** is offered on a deleted Moment or Echo that is still in the archive. It needs a written note of 1 to 500 characters and uses `restoreDeleted`. A refusal from spec 0021 (a Moment's author account is deleted, an Echo's Moment is not live, id already taken) is shown in plain words and changes no data. Only Moment restore checks the author's account; Echo restore does not, and this spec does not add that check. `restoreDeleted` writes its `item.restored` line before it checks, so every refusal also leaves one `action.failed` line; that is accepted. One `item.restored` audit line carries the reason.
- **AC-12**: A deleted item's detail page opens with a banner: who deleted it (the person, an admin by username, or the system), the reason, the type and note, when, the purge date and days left, and every purge extension with its note.
- **AC-13**: The console cannot edit. No form, action or data function in it changes a Moment's title, story, date, place, tags or photos, an Echo's text or photos, or a person's profile. The only changes it can make are delete, restore, and the sign out and audit check that already exist. A test reads the import lists of `src/app/actions/admin*.ts` and `src/lib/data/admin-console.ts` against an allowlist (`archiveMoment`, `archiveEcho`, `restoreDeleted`, the existing admin auth and audit functions) and fails on any other data layer import or any model write call (`create`, `update*`, `delete*`, `save`, `insertMany`, `bulkWrite`).
- **AC-14**: Pressing Delete twice, or deleting an item a person just deleted, makes no second archive row and shows "Already deleted" (new `ALREADY_DELETED` code in `errors.ts` and `messages.ts`). Pressing Restore twice shows "Already restored" (the existing `NOT_RESTORABLE`). Both change no data. Lists use a cursor, so an item deleted or restored between two page loads can be skipped or shown twice; that is accepted.
- **AC-15**: Every page works on a phone and on a desktop. Lists are stacked rows that line up as columns from the `md` breakpoint. There is no sideways page scroll at 360 px wide, every control has a label, and every action can be reached by keyboard.
- **AC-16**: Bad input never gives an error page. An invalid id, date, cursor or over long search gives an empty list and a short notice. An id that matches nothing opens the normal not found page. Search text is escaped before it is used in a pattern and is cut at 64 characters.

## Decision

**Chosen option**: Option 1: Server rendered admin pages that read through a new admin data module.

Build the console as Next.js server pages under `/admin`, with a new `src/lib/data/admin-console.ts` for every list and read, three Server Actions for delete and restore, and the existing archive and audit functions for every change.

## Feature design

**Data model sketch**:

No new collection. Reads use `User`, `Moment`, `Echo`, `Keepsake`, `Invite`, `DeletedItem` and `AuditEvent` as they are. Two small changes:
- `DeletedItem.adminReasonType`: optional string, one of `reported`, `unsafe`, `legal_request`, `spam`, `other`. Set only when `reason` is `admin`. Old rows have no value and need no backfill. `ArchiveOptions` gains `adminReasonType`; `getDeleted` and `toSummary` also return `extensions` and `adminReasonType`. The comment in `deleted-item.ts` saying only `retention.ts` reads the collection is updated to include `admin-console.ts`.
- New indexes: `Moment {createdAt:-1,_id:-1}`, `Echo {createdAt:-1,_id:-1}`, `User {createdAt:-1,_id:-1}`, and `DeletedItem {kind:1,active:1,deletedAt:-1,_id:-1}` unless an equal one already exists. They serve the list order. `pnpm db:indexes` builds them and the indexes test lists them.

**State transitions** (a Moment or Echo, as the console sees them):
live → deleted (person, admin or account delete) → live (restore) → ... A deleted item is erased for good only by feature 35, not here.

**Screens and actions** (all under `/admin`, all server rendered, all start with `verifyAdmin`):

| Surface | Kind | Key inputs | Key outputs | Key errors |
|---|---|---|---|---|
| `/admin` | page | none | counts, close to purge, sign in events | sign in redirect |
| `/admin/people` | page | `q`, `status`, `after` | 25 rows, next cursor, notice | notice only |
| `/admin/people/[id]` | page | user id | person detail (AC-6) | not found |
| `/admin/moments` | page | `author`, `from`, `to`, `status`, `id`, `after` | 25 rows, next cursor, notice | notice only |
| `/admin/moments/[id]` | page | Moment source id (live or archived) | detail (AC-7), delete or restore form | not found |
| `/admin/echoes` | page | same filters as moments | 25 rows, next cursor, notice | notice only |
| `/admin/echoes/[id]` | page | Echo source id | detail (AC-8) | not found |
| `adminDeleteItemAction` | Server Action | `kind`, `id`, `reasonType`, `note` | back to the detail page, now Deleted | `INVALID_INPUT`, `NOT_FOUND` ("Already deleted"), `AUDIT_FAILED` |
| `adminRestoreItemAction` | Server Action | `archiveId`, `note` | back to the detail page, now Live | `INVALID_INPUT`, `NOT_RESTORABLE` |

A Moment id in a URL is the Moment's own id. The page looks for a live Moment first, then an active archive row with that `sourceId`. An item restored or never deleted therefore keeps one stable address.

**Data module** `src/lib/data/admin-console.ts` (starts with `import "server-only"`, every function takes the admin `Actor` and calls a new exported `requireAdminOnly` that accepts `kind: "admin"` only; the private `requireAdmin` in `retention.ts` also lets `system` through and stays as it is):
`consoleCounts()`, `closeToPurge(limit)`, `listPeople(filter)`, `getPerson(id)`, `recentSignIns(userId)`, `listMoments(filter)`, `getMomentDetail(actor, id)`, `listEchoes(filter)`, `getEchoDetail(actor, id)`, `adminDelete(actor, kind, id, type, note)`, `adminRestore(actor, archiveId, note)`.

**Merging live and deleted rows** (AC-4, AC-5): each list asks the live collection and the archive for up to 26 rows older than the cursor, each already newest first, merges them by (time, id) descending, keeps 25, and builds the next cursor from the last kept row. The cursor is the existing `encodeCursor(time, id)`; for archive rows the id in the cursor, the query and the merge tie break is the archive row `_id`, not `sourceId`. Filters apply to both sources: author means `authorId` for live rows and `ownerId` for archive rows; the date range applies to the ordering time.

**Photos**: new `signedAdminPhotoUrl(key)` in `src/lib/storage.ts`. It signs with the current time (no day rounding) and `expiresIn` 900 seconds, so a link left in a browser tab dies in 15 minutes and a page refresh makes a new one. Thumbnails use `thumbKey`, the full size link uses `key`.

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Home | the six counts | `countDocuments` on `User`, `Moment`, `Echo`, `Invite`, `DeletedItem` with the filters named in AC-2 |
| Home | "close to purge" rows | `DeletedItem.purgeAfter` (kinds `moment`, `echo`, active) and `User.purgeAfter` (deleted accounts), now plus 30 days |
| Any list | "days left" | `purgeAfter` minus now, rounded up, never below 0 (derived at read time, UTC) |
| Any list | "who deleted it" name | `DeletedItem.deletedBy`; a person's `displayName` and username from `User` by id; an admin's `username` from `Admin`; `system` shows "the system" |
| Any list | author name | `authorId` or `ownerId` looked up in `User`; a deleted author shows "Former member" plus username |
| People list | Circle size | count of accepted `Friendship` rows for the person (same rule as `countCircle`) |
| Person detail | last seen | `User.lastSeenAt` |
| Person detail | recent sign ins | newest 10 `AuditEvent` with kind `user.sign_in` or `user.sign_in_failed` and the person as actor or subject |
| Moment detail | Echoes, photos, Companions | live: `Echo`, `Keepsake`, `User` reads; deleted: the archive `snapshot` |
| Moment detail | item history | `searchAudit({ item: id })`, first 20 rows |
| Moment detail | photo links | `signedAdminPhotoUrl(key)` |
| Delete | reason type and note | form fields; stored as `DeletedItem.adminReasonType`, `reasonNote`, and the audit `reason` |
| Delete or restore | the admin identity | `verifyAdmin()` (never from the form) |
| Delete | purge date | `deletedAt` plus `RETENTION_DAYS`, set by `archiveMoment` or `archiveEcho` as in spec 0021 |
| Restore | the archive row | `archiveId` from the page; the data layer re-reads it |

**Key invariants**:
- The console never calls a function that writes a Moment, Echo, Keepsake or user profile, except `archiveMoment`, `archiveEcho` and `restoreDeleted` (AC-13).
- Reads project explicit fields; `passwordHash`, `sessionVersion`, tokens and codes are never selected.
- An admin delete requires a non empty note or nothing is written. The audit line is written first, as in spec 0023 AC-5.
- `archiveMoment` and `archiveEcho` take `options.adminReasonType`; when `deletedBy.kind` is `admin` they require the note through `requireReason`, pass it as the audit `reason`, store it as `reasonNote`, and add `type=<adminReasonType>` to the audit `detail` (a small change to spec 0023's call).
- Lists are always paginated (25) and validated; no unbounded query.

**Security model**:
- Only a signed in admin (spec 0022) reaches any of this; the proxy gate, `assertGate` and `verifyAdmin` stay the layers. Server Actions are POST only and also check the gate marker.
- The admin can read everything and may change only by delete and restore, both with a reason, both audited, neither able to alter content.
- Personal data in view: names, emails, private writing and photos. The scope is India (IT Rules 2021, DPDP Rules 2025): the audit trail of spec 0023 is the accountability record, and the retention periods are the open legal question already recorded in the scope. This spec adds no new retention rule.
- Live reads are not logged (an engineer decision, see Consequences). Deleted item opens are.
- Photo links are short lived (15 minutes) and made only after the admin check. Responses carry the no cache headers from spec 0022.

**Configuration required**: none. The 15 minute link life and the 30 day "close to purge" window are constants in `src/lib/data/admin-rules.ts` (`ADMIN.photoLinkSeconds`, `ADMIN.purgeSoonDays`), next to the existing admin settings.

**Critical test scenarios** (data layer tests use the in memory database; page checks use `/check verify`):
- Happy path: sign in, search a username, open their Moment, delete it with type and note, see it labelled Deleted with 180 days, restore it with a note, see it Live, verifies **AC-3**, **AC-4**, **AC-7**, **AC-10**, **AC-11**, **AC-12**.
- Failure case: delete with an empty note or with the audit write failing leaves the Moment live and writes no archive row, verifies **AC-10**.
- Failure case: restore a Moment whose author's account is deleted is refused with a plain message, verifies **AC-11**.
- Failure case: double delete and double restore change nothing and say so, verifies **AC-14**.
- Auth/permission: a normal user cookie, no cookie and an expired admin session each get no console content on every route and action, verifies **AC-1**.
- Merge and paging: a live and an archive source interleave correctly across three pages with equal timestamps, verifies **AC-4**, **AC-5**.
- Bad input: invalid id, date, cursor and a 200 character search give a notice, never a thrown error, verifies **AC-16**.
- Privacy: person detail output contains no hash, token or address; the sign in block shows no IP, verifies **AC-6**.
- No edit walk: the write walk test passes, verifies **AC-13**.
- Photo links: a detail page's image address is a signed URL that expires in 15 minutes, verifies **AC-9**.

## Build plan

Approach is Skateboard (project default, `AGENTS.md`): the thinnest usable whole first, which here is "find a Moment, look at it, delete it, restore it". Everything else grows from there.

1. [x] Rules and shape: add `ADMIN.photoLinkSeconds`, `ADMIN.purgeSoonDays`, the reason type list and labels, `DeletedItem.adminReasonType`, the four indexes, `signedAdminPhotoUrl`, satisfies **AC-9**, **AC-10**, **AC-16**
2. [x] Admin delete and restore in the data layer (`requireAdminOnly`, `ALREADY_DELETED` in `errors.ts` and `messages.ts`, `getDeleted` returning `extensions` and `adminReasonType`): `adminDelete` and `adminRestore`, the audit `reason` and `type=` change in `archiveMoment` and `archiveEcho` for admin actors, double press behaviour, with tests, satisfies **AC-10**, **AC-11**, **AC-14**
3. [x] Moments reads: `listMoments` (merge and cursor), `getMomentDetail` (live and deleted, history, banner data), with tests, satisfies **AC-4**, **AC-7**, **AC-12**, **AC-16**
4. [x] First usable slice in the browser: the admin nav (Home, People, Moments, Echoes, Audit log, Sign out), `/admin/moments` list, `/admin/moments/[id]` detail with photos, the delete and restore forms and the two Server Actions, satisfies **AC-1**, **AC-4**, **AC-7**, **AC-9**, **AC-10**, **AC-11**, **AC-12**, **AC-15**
5. [x] Echoes: `listEchoes`, `getEchoDetail`, `/admin/echoes` and `/admin/echoes/[id]`, satisfies **AC-5**, **AC-8**
6. [x] People: `listPeople`, `getPerson`, `recentSignIns`, `/admin/people` and `/admin/people/[id]`, satisfies **AC-3**, **AC-6**
7. [x] Home: `consoleCounts`, `closeToPurge`, and the new blocks on `AdminHome` beside the existing events, satisfies **AC-2**
8. [ ] Guards and finish: the no edit walk test, the access test across every route and action, a phone width pass, `pnpm db:indexes`, satisfies **AC-1**, **AC-13**, **AC-15** (the walk tests are done; still open: `pnpm db:indexes` against your database and a look at the pages on a phone width screen)

## Consequences

**Positive**:
- One calm place to find anything, live or deleted, and act on it with a written reason.
- No new service, collection or secret; the console is thin glue over audited, tested data functions.
- Short lived photo links and a content blind change surface keep the exposure small.
- Every change is already in the tamper evident log from spec 0023.

**Negative / tradeoffs**:
- Opening a live Moment, Echo or person leaves no audit line, so the log cannot show who read live private content. Only deleted item opens are recorded. This is the engineer's choice; raise it again before opening Moments beyond family and close friends.
- Photos show without a click, so every detail page view displays private photos on screen.
- No text search: finding a Moment by a phrase means finding the author first.
- An Echo deleted together with its Moment has no page of its own.
- Lists scan with a pattern for people search (no index helps a "contains" match); fine for a small circle, to revisit if the user count passes a few thousand.
- Contains no restore for accounts, no hold or extend screen, no export and no author notice; those wait for feature 34.

**Neutral**:
- The list order for deleted rows is the deleted time, so a deleted Moment moves to the top of the list on the day it is deleted.
- Pending sign ups (spec 0017) are not shown; they own nothing and erase themselves.

## Follow-up

- [ ] Amend scope feature 33: the console lists People, Moments and Echoes; Keepsakes show inside their Moment or Echo, and an Invites list is not part of this release. Done when text keeps "restore it with a reason".
- [ ] Feature 34 adds the Extend and hold screens, the author notice question and the export; this console leaves room on the detail banner for them.
- [ ] Decide before wider launch whether live reads should write a lighter audit line (a daily count per admin and person is the runner up).
- [ ] `/develop` should read the relevant guide in `node_modules/next/dist/docs/` for `searchParams`, Server Actions and caching before writing pages, as `AGENTS.md` requires.
- [ ] Add `src/components/admin/AGENTS.md` (nav, row layout, banner, the no edit rule) once built; `/sync` can pick it up.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
