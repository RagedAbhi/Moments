# 0023. Admin audit trail

**Date**: 2026-11-26
**Status**: In Progress

## Summary

Moments gets one permanent log of what happened: every admin action, every delete and restore, and every sign in. Each line is chained to the one before it by a secret key hash (a fingerprint that only the app can make), so a changed or removed line shows up when you run a check. The app has no code that edits or deletes a line, and you read and search the log at `/admin/audit`. An admin action or a delete never happens without its line: the line is written first, and if it cannot be written the action stops.

## Requirements

**User stories**:
- As the owner, I want every admin action and every delete written to a log nobody can edit, so that I have proof of what happened if a person, a court or an authority asks.
- As the owner, I want to search the log by person, item, kind and date, so that I can answer "what happened to X" in a minute.
- As the owner, I want a check that tells me if any line was changed or removed, so that I can trust the log.
- As a person using Moments, I want no content of mine copied into the log, so that deleting my content really removes it from the content stores.

**Acceptance criteria** (the contract, each one checkable):
- **AC-1**: Every line has a number `seq` that counts 1, 2, 3 with no gaps, a key version `v` (1 for now), the hash of the line before it (`prevHash`) and its own `hash`. The hash is an HMAC (SHA 256, key `AUDIT_SECRET`) over the line's fields (including `v` and `sourceId`) and `prevHash`, computed from the values as they are stored (after Mongoose casts them), never from the raw input. `recordAudit` stops with a clear error if `AUDIT_SECRET` is missing or shorter than 32 characters.
- **AC-2**: Only `recordAudit` writes a line, and it only inserts. No function in the app updates, replaces or deletes an `AuditEvent` (a test walks the code and fails on one, as for `AdminEvent`). The one future exception is the purge of feature 35, which must also write the `AuditAnchor` (AC-12).
- **AC-3**: 20 writes at the same moment make 20 lines with distinct, consecutive `seq` values and a valid chain. A write that loses the race on `seq` waits a random 5 to 50 milliseconds, reads the newest line again, rebuilds the line with a fresh `at`, and retries, up to 20 times, then fails with `AUDIT_FAILED`.
- **AC-4**: The chain check walks the lines in batches of 1000, in `seq` order, from the anchor (or from 1), and reports the first broken number and a code for why: `hash_mismatch` (a changed field), `prev_mismatch` (a changed `prevHash`, or two lines whose contents were swapped, since the unique `seq` index means order can only change that way), `gap` (a missing number), and `anchor_mismatch`, `bad_anchor` or `head_lower` (AC-12, AC-13). A clean walk reports how many lines it checked and the head number and hash. The check never compares `at` values.
- **AC-5**: Deleting a Moment, an Echo or an account writes a line before anything is changed. For a Moment or Echo, `archiveMoment` and `archiveEcho` first read the item and work out the people and counts, then write the line (`content.deleted`, target `moment` or `echo` and the item's own id, `detail` `reason=<0021 code> keepsakes=N echoes=N`), and only then create the archive row. For an account, `deleteAccount` writes one `account.deleted` line (target `account`) before the account is marked deleted, with the Moment and friendship counts in `detail`, and the Moments archived inside it write no line of their own. The line is written only on the path that creates the archive row or wins the conditional mark; a resumed or repeated delete (`finishAccountDeletion`, a raced duplicate) writes nothing, and neither does an item that is already gone. If the line cannot be written, the delete does not happen and the person is told to try again. A line means "requested". If the main commit then fails (the archive row create, or the account mark), an `action.failed` line is written (best effort) with `of=<seq>`. Once the account is marked, a later step that stops is not a failure of the delete and writes no `action.failed`.
- **AC-6**: Every admin change writes its line first and fails if it cannot: restore a Moment or Echo (`item.restored`), restore an account (`account.restored`), extend a purge date (`retention.extended`, with the old and new date in `detail`). Each takes a written `reason` of 1 to 500 characters (a `system` actor needs one too); an empty reason is refused with the new `INVALID_INPUT` error and nothing happens, and `extendPurge` keeps its existing `INVALID_DATE` rule for an empty note. The reason is stored on the line. This is data level only: no page calls these yet, and feature 33 adds the admin forms that supply the reason. (Hold and export lines come with feature 34; the kinds are reserved here.)
- **AC-7**: An admin reading one item's detail (`getDeleted`) writes an `admin.viewed` line (target kind and id, the people in `subjectIds`, no reason). A list does not. `recordAdminView` is fail closed: if its line cannot be written, the read does not return. Opening a photo or making an export will call the same function when features 33 and 34 add them; this feature adds the function and the kinds.
- **AC-8**: A normal sign in writes `user.sign_in`, a wrong password for a real account writes `user.sign_in_failed`, a sign out writes `user.sign_out`. Each carries the network address and the browser string cut to 200 characters. The account is `actor.id` and `subjectIds` is `[accountId]`. A wrong password for an unknown username writes nothing, and neither does a throttled try (no typed text is ever stored, and bots cannot grow the log). A wrong password for an account that is pending (email not confirmed) or deleted writes `user.sign_in_failed` with `detail` `state=pending` or `state=deleted`. `verifyLogin` returns whether the account exists so the action does not look it up twice. `signOut` reads the session before it is destroyed, and the line is written before the redirect. These lines are best effort: if the write fails, the person still signs in and the failure is logged without any secret.
- **AC-9**: Every admin sign in event of spec 0022 is also written as an audit line, best effort, with the kind `admin.` plus the event kind (for example `admin.password_wrong`), the admin id in `actor.id` (none for an unknown name), `AdminEvent.detail` copied as it is, its address and browser string, and `sourceId` set to the `AdminEvent` `_id`. `AdminEvent` keeps its own rows and its own rules. One command, `pnpm audit:backfill`, copies, in `(at, _id)` order, only the `AdminEvent` rows that have no audit line for their `sourceId`; running it again, or after live mirroring has started, copies nothing twice.
- **AC-10**: `/admin/audit` shows the newest lines first, 50 to a page, with a "Next" link. It sorts and pages by `seq`. It filters by person (a username, a deleted account included; it matches `actor.id` or `subjectIds`), by item id (`target.id`), by kind (one choice per kind, with `admin.*` as one choice) and by date range on `at` (`YYYY-MM-DD`, UTC). An invalid filter value or `after` shows a short message and no rows, and no match shows "No lines match." Each row shows the number, time (`YYYY-MM-DD HH:mm UTC`), who (`actor.name`), what, the target, the people involved (usernames looked up in one batch, deleted accounts included), the reason and the detail. A person without a live admin session is sent to `/admin`.
- **AC-11**: No line holds content or a secret. `detail` is built only by the code that writes the line from numbers, ids, kind names and dates (never from typed text), the reason is the admin's own words, and a test writes a line from every wired source and fails if a password, token, code, email address or Moment text appears in it.
- **AC-12**: `AuditAnchor` (one row: `seq`, `hash`, `at`, `mac`) is the shape feature 35's purge writes when it drops whole old lines from the start of the chain. `mac` is an HMAC (key `AUDIT_SECRET`) over `seq`, `hash` and `at`. The purge writes the anchor first, then deletes, and also writes a `purge.done` line. With an anchor present, the check verifies `mac` (else `bad_anchor`), refuses an anchor that removed lines younger than 1 year (else `anchor_mismatch`), ignores lines at or below `anchor.seq`, starts at `anchor.seq + 1` and expects the first line's `prevHash` to equal `anchor.hash`. Nothing in this feature writes an anchor; a test proves it. Lines are kept 1 year by the rule; until feature 35 ships, none is removed.
- **AC-13**: The Check button on `/admin/audit` and `pnpm audit:verify` (exit code 1 on a failure) both run the check from AC-4 and write an `audit.checked` line with the result (`ok` or the first broken number) and the head number checked. The next check also fails with `head_lower` if the head number it finds is lower than the head recorded by the last `audit.checked` line (lines taken off the end). The page and `pnpm audit:verify` both show the head number and hash, so the owner can keep a copy outside the database (an email to themselves, a note).
- **AC-14**: Normal sign in, delete, restore and the admin sign in behave as before, and the set of tests that fail today does not grow. Existing callers of `restoreDeleted`, `extendPurge` and `restoreAccountAsAdmin` are updated for the new `reason` input.

## Decision

**Chosen option**: Option 1: one new `AuditEvent` collection with a single hash chain, written by one function, fail closed for admin actions and deletes.

One log for admin actions and user activity, chained by number and HMAC, with no edit or delete code in the app, read and checked at `/admin/audit`.

**Implementation skills**: none installed for this area. Follows `AGENTS.md` rules (rules and database access in `src/lib/data`, Server Actions in `src/app/actions`, `import "server-only"`, Prettier) and `src/lib/data/AGENTS.md`.

## Feature design

**Data model** (two new collections; `User`, `Admin`, `AdminEvent` and `DeletedItem` are not changed):

| Collection | Fields | Rules |
|---|---|---|
| `AuditEvent` | `_id`, `seq` (int, required), `v` (int, 1), `at` (Date, required), `actor` `{ kind: user\|admin\|system, id?: ObjectId, name?: string }`, `kind` (enum, below), `target` `{ kind: moment\|echo\|keepsake\|account\|session\|device\|audit, id?: ObjectId }`, `subjectIds` (ObjectId[] of `User`, stored sorted by hex text), `reason?` (string, up to 500), `detail?` (string, up to 300), `ip?`, `userAgent?` (sign in lines only, browser cut to 200), `sourceId?` (ObjectId of the mirrored or copied `AdminEvent`), `prevHash`, `hash` | Unique `{ seq: 1 }`. Unique `{ sourceId: 1 }` with a `partialFilterExpression` for existing values (not sparse). Indexes `{ at: -1 }`, `{ "actor.id": 1, seq: -1 }`, `{ subjectIds: 1, seq: -1 }`, `{ "target.id": 1, seq: -1 }`, `{ kind: 1, seq: -1 }`. No TTL. Never updated or deleted. `prevHash` of line 1 is 64 zeros. |
| `AuditAnchor` | `_id`, `key: "anchor"` (unique), `seq`, `hash`, `at`, `mac` | At most one row. Empty until feature 35 writes it. |

`v`, `sourceId` and `mac` were added after the data model was confirmed. `v` is the key version (so a future re seal can tell keys apart), `sourceId` stops a line from being copied twice, and `mac` protects the anchor.

**Relationships**: `AuditEvent.actor.id` points to a `User` or an `Admin` (many to one). `subjectIds` points to many `User` rows (many to many). `seq` links a line to the one before it. `AuditAnchor.seq` points to a number that no longer has a live line.

**Event kinds** (one enum in `src/lib/data/audit-rules.ts`):

| Kind | Written by | Actor | Target | Notes |
|---|---|---|---|---|
| `user.sign_in`, `user.sign_in_failed`, `user.sign_out` | the sign in and sign out Server Actions | user (`actor.id` and `subjectIds` are the account) | `session`, no id | best effort, with ip and browser; `detail` `state=pending` or `state=deleted` for those accounts |
| `content.deleted` | `archiveMoment`, `archiveEcho` | user, admin or system | `moment` or `echo` + id | `detail`: `reason=<0021 code> keepsakes=N echoes=N`; `target.id` is always the item's own id |
| `account.deleted`, `account.restored` | `deleteAccount`, `restoreAccount`, `restoreAccountAsAdmin` | user or admin | `account` + id | `detail` on delete: `moments=N friendships=N`; restore by the owner has no `reason`; restore by the admin needs one |
| `item.restored` | `restoreDeleted` | admin (or user for own undo) | `moment` or `echo` + the item's own id | `detail`: `archive=<DeletedItem id>`; admin needs `reason` |
| `retention.extended` | `extendPurge` | admin | the item | `detail`: `from=YYYY-MM-DD to=YYYY-MM-DD archive=<DeletedItem id>`; needs `reason` |
| `admin.viewed` | `recordAdminView` (fail closed) | admin | the item | no reason |
| `admin.<event>` | `recordAdminEvent` (0022) | admin or none | `session` or `device` | the 16 sign in event kinds; best effort; `sourceId` set |
| `audit.checked` | the Check button, `pnpm audit:verify` | admin or system | `audit` | `detail`: `ok head=<seq> hash=<first 12 hex>` or `broken at=<seq> why=<code>` |
| `action.failed` | the wiring code when an action fails after its line | same as the first line | same | `detail`: `of=<seq>` |
| `hold.placed`, `hold.released`, `export.made` | reserved for feature 34 | | | not written by this feature |
| `purge.done` | reserved for feature 35, written with the anchor | system | | not written by this feature |

**The hash**: `hash = HMAC_SHA256(AUDIT_SECRET, canonical)` as hex, where `canonical` is this JSON with fixed key order and no spaces, built from the stored values (ids as hex text, `at` as a whole number of milliseconds, an empty string treated as null, and a writer that never stores an empty string): `[v, seq, at, actor.kind, actor.id or null, actor.name or null, kind, target.kind or null, target.id or null, subjectIds (already sorted), reason or null, detail or null, ip or null, userAgent or null, sourceId or null, prevHash]`.

**Writing a line** (`recordAudit` in `src/lib/data/audit.ts`): read the newest line (`seq` and `hash`, or `0` and 64 zeros), build the next line, insert it. A duplicate key error on `seq` means another write won: wait a random 5 to 50 milliseconds, read again, rebuild the line with a fresh `at`, and retry, up to 20 times, then throw `AUDIT_FAILED`. The writer enforces the `detail` cap of 300 characters and builds `detail` only from ids, numbers, dates as `YYYY-MM-DD` and kind names. `recordAuditBestEffort` calls it inside a try and catch for the sign in lines.

**State transitions**: none (a line has no states). One flow to keep in mind for deletes and admin changes: `write line (requested)` → `do the action` → if the main commit fails, `write action.failed`.

**Surfaces**:

| Surface | Inputs | Output | Auth | Key errors |
|---|---|---|---|---|
| Data `recordAudit`, `recordAuditBestEffort`, `recordAdminView`, `searchAudit`, `verifyAuditChain` (`src/lib/data/audit.ts`) | per function | per function | the callers decide; `searchAudit` and `verifyAuditChain` take the admin actor | `AUDIT_FAILED`, `INVALID_INPUT`, `NOT_FOUND` |
| Changed data functions | `restoreDeleted(actor, id, reason)`, `extendPurge(actor, id, until, reason)`, `restoreAccountAsAdmin(actor, userId, reason)` (the 0021 note field becomes the reason) | as before | admin actor | `INVALID_INPUT` for an empty reason |
| Page `/admin/audit` | query: `person`, `item`, `kind`, `from`, `to`, `after` (a `seq`) | the lines (AC-10) and the Check button | `verifyAdmin()` (sends a person without a live session to `/admin`) | none |
| Server Action `auditCheckAction` | none | the check result and a new `audit.checked` line | `assertGate()` and `verifyAdmin()` | `AUDIT_FAILED` |
| Link on the `/admin` home page | none | a link "Audit log" to `/admin/audit` | live admin session | none |
| Commands `pnpm audit:verify`, `pnpm audit:backfill` (`scripts/`, read `.env.local`) | none | the check result; the number of lines copied | machine access | none |
| Setting `AUDIT_SECRET` | | key for the hash and the anchor `mac`, at least 32 characters (also set in the test setup) | | `recordAudit` stops with a clear error without it |

New error codes: `AUDIT_FAILED` (message in `src/lib/messages.ts`: "Something went wrong, nothing was changed. Please try again.") and `INVALID_INPUT` (for an empty reason; its own message).

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| any line | `seq`, `prevHash` | the newest `AuditEvent` read inside `recordAudit` (or `0` and 64 zeros) |
| any line | `at` | the server clock when the line is built |
| any line | `hash` | HMAC of the canonical form, key `AUDIT_SECRET` |
| delete lines | actor `kind`, `id` | the `Actor` the caller already passes to `archiveMoment`, `archiveEcho`, `deleteAccount` (spec 0021) |
| any user or admin line | `actor.name` | the username read from the `User` or `Admin` row at write time |
| any user or admin line | `actor.name` | read from the `User` or `Admin` row found by `actor.id` inside `recordAudit` (the `Actor` type carries no name) |
| delete lines | `subjectIds` | the author plus every person found in the item (the same set 0021 stores as `DeletedItem.subjectIds`); for an account, the account id |
| delete lines | reason code | the 0021 `DeletedItem.reason` (`author_delete`, `moment_author_removed_echo`, `account_deleted`, `admin`) |
| delete lines | Keepsake and Echo counts | the counts the archive step already has when it copies the item |
| admin change lines | `reason` | the `reason` input of the function (the admin's own words) |
| `retention.extended` | old and new date | `purgeAfter` before and after, from `extendPurge` |
| `user.sign_in*`, `user.sign_out` | ip, browser | `clientIp(headers)` from `src/lib/ip.ts`; `user-agent` header cut to 200 characters |
| `user.sign_in_failed` | the account | the `User` row found by the typed username; no typed text stored |
| `admin.<event>` | ip, browser, admin id | the same values `recordAdminEvent` already receives |
| `/admin/audit` person filter | the person's id | `User.findOne({ username })` on the normalized typed username, a deleted account included (marked in the code with the 0021 reason comment) |
| `/admin/audit` rows | usernames for `subjectIds` | one batch lookup of `User` rows by id, deleted accounts included |
| `/admin/audit` kind filter | the choices | the `AuditEvent` kind enum, `admin.*` shown as one choice |
| `/admin/audit` times | shown time | stored `at`, shown as UTC with the label |
| check | the head | the newest `seq` and `hash` found by the walk |
| check | anchor trust | `AuditAnchor.mac` recomputed with `AUDIT_SECRET`, and the age rule of AC-12 |
| mirror and backfill | `sourceId` | the `AdminEvent._id` |
| sign in lines | whether the account exists | the new result of `verifyLogin` |
| check | the expected earlier head | `detail` of the newest `audit.checked` line |
| backfill | `sourceId`, `at`, ip, browser, admin id | the `AdminEvent` row being copied |

**Key invariants**:
- A line is only ever inserted, by `recordAudit`. No update, replace, delete or bulk write on `AuditEvent` exists in the app (walk test).
- `seq` is contiguous and unique (unique index); `prevHash` always equals the `hash` of line `seq - 1` (or the anchor, or 64 zeros).
- For an admin change or a delete, the line is written before the action. A failed line stops the action.
- No line holds content, a typed username, a password, a token, a code or an email address. `detail` is made only by the writing code.
- Every line is hashed with its key version, and the anchor carries its own `mac`.
- `AdminEvent` is not changed: its rows, its `locked` once rule and the home page stay as built in 0022.
- The audit page and the Check button run only for a live admin session, and the check changes nothing except its own `audit.checked` line.

**Security model**:
- Only an admin (`verifyAdmin()`) reads the log. There is no user facing view of it.
- The hash key `AUDIT_SECRET` is separate from `SESSION_SECRET`, so a routine session secret change cannot break the chain. Someone with database access only (no `AUDIT_SECRET`) can change or remove a line, but cannot make the chain valid again, so the check shows it, and a forged anchor fails its `mac`. Someone with the database and the key can rewrite the whole chain. The defence is the head (number and hash) shown on the page and printed by `pnpm audit:verify`, which the owner can keep outside the database; lines taken off the very end are only caught against such a copy or the head of an earlier `audit.checked` line.
- Lines hold ids and kind names, not content, so erasing a person's content does not leave their words in the log. Sign in lines hold an address and a browser string, which are personal data; they are kept for the 1 year log rule and then removed by the purge of feature 35.
- Compliance scope: India IT Rules 2021 (rule 3(1)(g)), CERT In 2022 log directions and the DPDP Rules 2025 (one year for logs), as listed in Release 5 of the scope. Not legal advice; confirm with a lawyer.

**Configuration required**:
- `AUDIT_SECRET`: at least 32 random characters, set in `.env.local` and Vercel. Never change it after the first line is written; a change breaks the chain from that line on. Add it to `.env.example`.

**Critical test scenarios**:
- 20 parallel writes give 20 consecutive numbers and a clean check; a forced race retries and succeeds; 21 forced losses throw `AUDIT_FAILED`; a missing or short `AUDIT_SECRET` stops the write, verifies **AC-1**, **AC-3**.
- Change one field of a stored line, remove a middle line, swap the contents of two lines, remove the last line after a check: the check names the first broken number and the right code each time, verifies **AC-4**, **AC-13**.
- A walk test finds no update or delete of `AuditEvent` anywhere in `src` or `scripts`, verifies **AC-2**.
- Delete a Moment, an Echo and an account: each leaves its line before the removal with the right subjects and no content; with the log forced to fail, nothing is deleted; with the delete forced to fail, an `action.failed` line exists, verifies **AC-5**, **AC-11**.
- Restore, restore account and extend: each needs a reason and leaves its line; an empty reason or a failing log stops the action; `getDeleted` leaves `admin.viewed` and `listDeleted` leaves nothing, verifies **AC-6**, **AC-7**.
- Sign in, wrong password for a real account, wrong password for an unknown name, sign out: lines for the first three kinds that carry an account, none for the unknown name; a failing log does not stop the sign in, verifies **AC-8**.
- Admin sign in events show up as `admin.` lines; the backfill copies old rows once and a second run copies none, verifies **AC-9**.
- The page filters by person (deleted account too), item, kind and dates, pages by 50, and sends a guest to `/admin`, verifies **AC-10**.
- With a valid anchor row and the lines before it gone, the check passes; with a wrong hash, a wrong `mac` or an anchor that is too recent it fails; nothing in this feature writes an anchor (a code walk), verifies **AC-12**.
- A resumed or repeated delete writes no second line; an item already gone writes none; an account delete writes one line and its Moments write none; `retention.extended` carries the from and to dates, verifies **AC-5**, **AC-6**.
- A browser string that holds an email address is stored cut and unchanged, and no stored `detail` ever holds typed text, verifies **AC-11**.
- `pnpm audit:verify` writes an `audit.checked` line and exits 1 on a break; the page shows 50 rows and a Next link, the time format, the admin kind filter, the person filter for sign in lines, and the empty and invalid filter states, verifies **AC-10**, **AC-13**.
- Live mirroring and then the backfill copy each `AdminEvent` once, verifies **AC-9**.
- A line from every wired source holds no secret, address or content text, verifies **AC-11**.
- The existing 0021, 0022 and sign in tests still pass, verifies **AC-14**.

## Build plan

Approach: Skateboard (the project default): the thinnest usable whole first (the log, the check and the page, fed by the sign in events that already exist), then grow it by wiring each source.

1. Models `AuditEvent` and `AuditAnchor`, `AUDIT_SECRET` in `.env.example` and the test setup, the kinds in `audit-rules.ts`, the `AUDIT_FAILED` and `INVALID_INPUT` codes and messages, the indexes in `db:indexes`, satisfies **AC-1**, **AC-12**
2. `recordAudit`, `recordAuditBestEffort`, the hash, the retry, and `verifyAuditChain` with the anchor and head rules, satisfies **AC-1**, **AC-3**, **AC-4**, **AC-12**, **AC-13**
3. Feed the log from admin sign in (`recordAdminEvent` also writes the `admin.` line, best effort, with `sourceId`) and `pnpm audit:backfill`, satisfies **AC-9**, **AC-11**, **AC-14**
4. `searchAudit`, the page `/admin/audit` with filters, paging and the Check button, `auditCheckAction`, the link on the home page, `pnpm audit:verify`, satisfies **AC-10**, **AC-13**
5. Wire user sign in, failed sign in and sign out (including the `verifyLogin` result), satisfies **AC-8**, **AC-11**, **AC-14**
6. Wire deletes: `archiveMoment`, `archiveEcho`, `deleteAccount` write the line first (only on the creating path) and write `action.failed` on a later failure of the main commit, satisfies **AC-5**, **AC-11**, **AC-14**
7. Wire admin changes and reads: `reason` on `restoreDeleted`, `extendPurge`, `restoreAccountAsAdmin`, the `admin.viewed` line in `getDeleted`, `recordAdminView`, and the callers updated, satisfies **AC-6**, **AC-7**, **AC-14**
8. Tests for every scenario above, the walk tests (including that nothing writes an anchor), a line in `src/lib/data/AGENTS.md`, satisfies **AC-1** to **AC-14**

## Consequences

**Positive**:
- One place answers "what happened to this person or item" for admin actions, deletes and sign ins.
- A changed or removed line is detectable, which is the proof the scope asks for.
- No content is copied, so the log does not undo the erasure rules of spec 0021.
- The sign in code and home page of spec 0022 stay as built; only one extra call is added.

**Negative / tradeoffs**:
- Every delete and admin change now does one more database write before it, and fails if that write fails (chosen on purpose).
- Writes share one chain, so two at once may retry. Fine for a small circle; a busy product would need a different shape.
- The check cannot see lines removed from the very end unless a copy of the head exists outside the database (or an earlier `audit.checked` line recorded a higher head). The page and command show the head so you can keep one.
- A line means "requested": a crash between the line and the action leaves a line with no result and no `action.failed`. The chain stays valid; read a lone line as "tried". A database transaction would close this gap but needs a replica set in tests, so it was not chosen.
- Someone with the database and `AUDIT_SECRET` can rebuild the whole chain. This is tamper evident, not tamper proof.
- Wrong passwords for unknown usernames are not in the user side log (only the admin side keeps them), so a bot cannot grow it.
- Failed user sign in lines hold the address and browser of a real account's wrong tries, which is personal data kept for the log period.
- Rotating `AUDIT_SECRET` breaks the chain; it needs a deliberate re seal that this spec does not build.
- Keepsakes are logged inside their Moment or Echo line (a count in `detail`); the app has no standalone Keepsake delete today. A later one must add its own line.

**Neutral**:
- Adds two collections, one setting, two commands and one page.
- Feature 35's purge must write the anchor; feature 34 adds its own kinds.

## Follow-up

- [ ] Set `AUDIT_SECRET` in `.env.local` and Vercel before the first build runs, and run `pnpm db:indexes`.
- [ ] Feature 35 (purge) must write the signed `AuditAnchor` and a `purge.done` line first, then drop whole old lines from the start of the chain only; it also owns the 1 year removal.
- [ ] Feature 33 adds the admin forms that supply `reason` to restore and extend, and the callers of `recordAdminView`.
- [ ] Features 33 and 34 call `recordAdminView` for a photo open, an export and a hold; they add the `hold.*` and `export.made` lines.
- [ ] Send the chain head (`seq` and `hash`) somewhere outside the database on a schedule (for example a daily email) so a database plus key rewrite is also detectable. Decide with feature 35's daily job; until then, note the head shown on `/admin/audit` now and then.
- [ ] Add a line to `src/lib/data/AGENTS.md` and root `AGENTS.md` about the audit log and the "line first, then the action" rule (run `/sync` after the build).
- [ ] Confirm the 1 year and the stored address and browser string with a lawyer before opening Moments beyond family and close friends.
- [ ] Decide later whether the owner should see their own sign in history in Settings (not part of this feature).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
