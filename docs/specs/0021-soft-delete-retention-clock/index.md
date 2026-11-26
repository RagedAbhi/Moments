# 0021. Soft delete and the retention clock

**Date**: 2026-11-26
**Status**: In Progress

## Summary

Today, deleting a Moment or an Echo erases the rows and the photo files at once. This spec changes that: a delete hides the thing from everyone immediately, but a full copy goes into a private archive, and the photo files stay where they are. Each archived item carries a date (180 days after the delete) before which nothing may be erased for good. It also adds Delete my account, which hides the person and their Moments the same way and can be undone for 14 days. The admin screens (features 31 to 34) and the purge job (feature 35) build on the archive made here.

## Requirements

**User stories**:
- As a person, I want my deleted Moment to disappear from every screen at once, so that nobody sees it again.
- As a person, I want to delete my account from Settings and change my mind for 14 days, so that a slip is not permanent.
- As the owner, I want every deleted Moment, Echo and account kept for a set time with who deleted it and why, so that I can answer a lawful request.
- As the owner, I want to restore an item or push its erase date later, so that I can fix a mistake or keep evidence longer.

**Acceptance criteria**:
- **AC-1**: When an author deletes a Moment, one `DeletedItem` of kind `moment` is saved first, holding the Moment, its Echoes and all their Keepsake rows (photo file keys included). Then the live Moment, Echoes and Keepsakes are removed. The Moment vanishes from the Hearth, Journal, Search, profiles, likes and notifications. The photo files stay in the bucket.
- **AC-2**: When an Echo is deleted (by its author or by the Moment's author), one `DeletedItem` of kind `echo` is saved first with the Echo and its Keepsake rows, then the live rows are removed. The reason is `author_delete` or `moment_author_removed_echo`.
- **AC-3**: A delete never loses data and can be finished after a failure. The archive row is written first. Then the live rows go in this order: the Moment row first (so adding an Echo is refused from then on), then any Echoes and Keepsakes still there, which are added to the archive snapshot before they are erased, so an Echo added a moment earlier is not lost. If a step fails, running the delete again finds the active archive row, finishes the removal from it and makes no second row (idempotent). The delete does not depend on the Moment row still existing.
- **AC-4**: Every archived row stores `purgeAfter` equal to `deletedAt` plus `RETENTION_DAYS` (180). The value is copied onto the row when it is deleted, so changing the setting later never shortens an existing row.
- **AC-5**: Notifications about a deleted Moment or Echo are still erased, as today. They are not archived.
- **AC-6**: Delete my account (Settings) asks for the password. It then, in this order: marks the account deleted (with `undoUntil` 14 days ahead and `purgeAfter` 180 days ahead) and ends every session; archives each Moment the person authored (reason `account_deleted`, one shared `batchId`); archives all their friendship rows, accepted and pending; takes them out of other people's pending tags (the Moment ids are kept on the archive row so a restore can put them back); cancels their open invites; erases the notifications they caused; and sends a confirmation email saying how to undo it (skipped when the account has no confirmed email). The last step sets `deletionDoneAt`. A `finishAccountDeletion(userId)` repeats any missing step and is safe to run again: the delete action calls it before it replies, the restore sign in path calls it, and the admin or the purge can call it. The screen says plainly that some data is kept for a legal period, and for how long.
- **AC-7**: A deleted account cannot sign in. During the 14 days, the right username and password lead to a Restore my account page; pressing Restore undoes everything in that `batchId` and signs the person in. Wrong password, or after `undoUntil`, gets the same plain refusal as a wrong password, and a correct password after `undoUntil` does not count as a throttle failure. Restore works only while `deletedAt` is set (a conditional update), so the restore cookie cannot be used twice. The admin can restore after 14 days too (AC-10). A deleted account never passes the session check (`findSessionUser` returns null), whatever its session version.
- **AC-8**: A deleted person is invisible to others. One shared `NOT_DELETED` filter (next to `NOT_PENDING` in `friends.ts`) and one name helper are used by every lookup of other people: Circle lists and counts (`listFriends`, `countCircle`), the mention and people pickers, `getFriend` and `friendStatusWith`, `listRequests`, Circle search and Search, invite checks (`checkInvite`, `confirmedUserIdByEmail`, `findConfirmedUserIdByEmail`), `requestReset` and `resendVerification` (no email goes to a deleted account), notification actor names, Echo author names, feed and Hearth names (`namePeople`, `hydrate`, `loadEchoes`, `describePosts`, `toFeedPosts`). Their profile page is not found. A test walks every `User.find` and `Friendship.find` in `src/lib/data` and fails on one that has neither the filter nor a reason listed beside it. Their username and confirmed email stay reserved, so nobody can sign up with them until the account is purged.
- **AC-9**: Echoes the person wrote on other people's Moments stay. Their tags (Shared with) and likes on other people's Moments stay. Every place that shows their name shows **Former member** instead, with no link and no avatar.
- **AC-10**: The data layer has restore functions for a Moment, an Echo and an account batch, taking an actor (`user`, `admin` or `system`). A restore is refused when: the Moment's author account is deleted (restore the account first); the Echo's Moment is not live; or a live row with the same id already exists. A restore puts back the same ids and sets `restoredAt` on the archive row.
- **AC-11**: The data layer can move one item's `purgeAfter` later, with a required note and the actor. Moving it earlier is refused.
- **AC-12**: The data layer can list archived items (filter by kind, owner, deleted date, and whether restored) and read one in full, for the admin console to use later. No screen for people reads them.
- **AC-13**: No live read path returns archived content. A test per path (Hearth, Journal, Search, profile Moments, Echo list, likes, mentions, notifications) proves a deleted Moment is absent.
- **AC-14**: Nothing in this feature erases an archived row or a photo file. A row past `purgeAfter` is still readable until feature 35 runs.
- **AC-15**: Existing accounts, Moments and Echoes need no migration. Missing delete fields mean "not deleted". The new indexes are built by `pnpm db:indexes`.
- **AC-16**: Invites and sign up never build a link to a deleted person. Confirming an email whose `pendingInviterId` is a deleted account makes no friendship. Checking an invite for an email that belongs to a deleted account answers the same as "already has an account" and sends no mail.
- **AC-17**: A restore is safe to repeat and to resume. It inserts with the original ids, catches a duplicate key error (code 11000) as `NOT_RESTORABLE`, removes what it inserted if it fails halfway, and sets `restoredAt` last. Restoring friendships skips a row whose pair already exists and does not rerun the friendship hooks. Restoring a Moment brings it back as it was, including its Companions. Restoring an Echo whose author's account is deleted is allowed (shown as Former member). Invites cancelled at account deletion and notifications erased at delete stay gone.
- **AC-18**: The archive can answer "everything about person X". Each row stores `subjectIds`, every user id in its snapshot (authors, Echo authors, Companions, mentioned people, uploaders), and it is indexed.

## Decision

**Chosen option**: Option 1: Archive collection for Moments and Echoes, in place flag for accounts.

Deleted Moments and Echoes are moved into a separate `DeletedItem` collection; accounts get delete fields on the `User` row, because other people's Echoes, tags and likes still point at them.

## Feature design

**Data model**

New collection `DeletedItem` (`src/models/deleted-item.ts`):

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | |
| `kind` | `moment` \| `echo` \| `friendship` | |
| `sourceId` | ObjectId | the original `_id`, reused on restore |
| `ownerId` | ObjectId (User) | the author; for a friendship, the person whose account was deleted |
| `momentId` | ObjectId, optional | for an Echo, its Moment |
| `snapshot` | Mixed | `moment`: `{ moment, echoes[], keepsakes[] }`. `echo`: `{ echo, keepsakes[] }`. `friendship`: the row. Keepsakes keep `key` and `thumbKey` |
| `deletedAt` | Date | |
| `deletedBy` | `{ kind: "user"\|"admin"\|"system", id: ObjectId \| null }` | |
| `reason` | `author_delete` \| `moment_author_removed_echo` \| `account_deleted` \| `admin` | |
| `reasonNote` | string, optional, max 500 | |
| `batchId` | ObjectId, optional | the account deletion that caused it |
| `purgeAfter` | Date | `deletedAt` plus 180 days, stored per row |
| `subjectIds` | ObjectId[] | every user id found in the snapshot, for "everything about person X" (AC-18) |
| `pendingTagMomentIds` | ObjectId[], optional | on a friendship row of a deleted account: the Moments where that person was a pending tag, so a restore can put them back |
| `parentId` | ObjectId, optional | only when a very large Moment is split: Echo rows saved separately with the same `batchId` and the Moment row's id here. Used when the snapshot would pass about 12 MB (the document limit is 16 MB) |
| `restoredAt` | Date, optional | set on restore, the row stays as history |
| `active` | true, unset on restore | only so a partial unique index can stop a second live archive row |

Indexes: `{ kind: 1, sourceId: 1 }` unique with partial filter `{ active: true }`; `{ purgeAfter: 1 }`; `{ ownerId: 1, deletedAt: -1 }`; `{ batchId: 1 }` sparse; `{ subjectIds: 1 }`.

`User` gets five optional fields: `deletedAt`, `undoUntil`, `purgeAfter`, `deletedBatchId`, `deletionDoneAt` (set by the last step of the account delete, empty means "finish it"). Do not reuse `pendingUntil`: it has a TTL index that erases the row.

No change to `Moment`, `Echo`, `Keepsake`, `Friendship` models.

**State transitions**
- Moment, Echo: live → archived (`active: true`) → restored (`restoredAt` set, `active` unset). A restored item can be deleted again and gets a new row.
- Account: live → deleted (`deletedAt` set) → restored (fields unset) or, later, purged (feature 35).

**Actions and functions**

| Surface | Inputs | Output | Auth | Key errors |
|---|---|---|---|---|
| `deleteMoment` (existing, `moments.ts`) | viewerId, momentId | void | Moment author | NOT_FOUND |
| `deleteEcho` (existing, `echoes.ts`) | viewerId, echoId | void | Echo author or Moment author | NOT_FOUND |
| `deleteAccount` (new, `account.ts`) | viewerId, password, ip (for the sign in throttle keys) | void | signed in | WRONG_PASSWORD, RATE_LIMITED |
| `finishAccountDeletion` (new) | userId | void | internal: the delete action, restore sign in path, admin, purge | none |
| `checkCredentials` (existing, `users.ts`) | username, password, ip | adds result `deleted_restorable` with userId. Every other caller (for example `changePendingEmail`) must handle it as "refused" | none | same refusal as a wrong password |
| `restoreAccount` (new) | userId from the restore cookie | void | holder of the short restore cookie | NOT_FOUND, EXPIRED |
| `listDeleted`, `getDeleted` (new, `retention.ts`) | filters, cursor / id | rows | admin actor only | NOT_FOUND |
| `restoreDeleted` (new) | archive id, actor | void | admin actor | NOT_RESTORABLE (new code) |
| `extendPurge` (new) | archive id, newDate, note, actor | void | admin actor | INVALID_DATE (earlier than now), NOT_FOUND |
| Server Actions `deleteAccountAction`, `restoreAccountAction` (new, `src/app/actions/account.ts`) | form | form state | session / restore cookie | mapped in `messages.ts` |

New error codes in `errors.ts`: `NOT_RESTORABLE`, `INVALID_DATE`.

**Value sourcing**

| Action | Value | Source |
|---|---|---|
| any archive | `deletedAt` | server clock at the call |
| any archive | `purgeAfter` | `deletedAt` plus `RETENTION_DAYS` from `rules.ts` (env override `RETENTION_DAYS`) |
| user delete | `deletedBy` | `{ kind: "user", id: viewerId }` from the session |
| Echo removed by the Moment's author | `reason` | derived: Echo `authorId` differs from the viewer |
| account delete | `batchId` | a new ObjectId made once per call |
| account delete | `undoUntil` | `deletedAt` plus `ACCOUNT_UNDO_DAYS` (14, env override) |
| restore, extend | actor | passed in by the caller (admin console, feature 31); no admin identity exists yet, so tests use a fixture actor |
| restore page | which account | a 10 minute signed cookie (`restore`, iron-session) set only after the right password; holds the userId |
| "Former member" | name | derived: the `User` row has `deletedAt`. Missing rows keep today's "Someone" |

**Key invariants**
- The archive row is written, and read back as saved, before any live row is removed.
- One live archive row per `{kind, sourceId}` (the partial unique index), so a retried delete never doubles.
- Remove order for a Moment: archive row, then the Moment row, then leftover Echoes and Keepsakes (added to the snapshot first). A retry finishes from the archive row.
- The moments of a deleted person are found with `Moment.find({ authorId })` (existing index). Other people's Echoes on them are archived with the Moment, owned by the deleted person, and those writers lose them without a notice.
- Archived content is never reachable by a screen for people. Only `retention.ts` reads `DeletedItem`.
- Photo files are never deleted by this feature (the `deleteObjects` calls on delete are removed).
- `purgeAfter` only moves later, never earlier, through `extendPurge`.
- A deleted `User` row is never returned by any lookup of other people (same places that skip pending accounts: `findUserByUsername`, `requestFriend`, `searchPeople`, mention and picker lists), and never counted in Circle lists.

**Security model**
- Moment and Echo deletes keep today's rules (author, and the Moment's author for Echoes).
- Account delete needs the current password, is rate limited with the same sign in throttle, and sends an email to the confirmed address.
- The restore cookie is short lived, httpOnly, holds only the userId, and works once.
- `listDeleted`, `getDeleted`, `restoreDeleted` and `extendPurge` are data functions only. They are not wired to any route or Server Action here; feature 31 puts the admin session in front of them.
- Compliance scope: India IT Rules 2021 rule 3(1)(g) and (h) (keep removed content and account data at least 180 days), the DPDP Rules 2025 (erasure, with a one year floor for logs, handled in feature 32), and a possible legal duty to keep records for police or courts. Nothing in the archive is logged: no body, email or token goes to logs.

**Configuration required**
- `RETENTION_DAYS` (optional, default 180): archive length. For tests only; never lower in production.
- `ACCOUNT_UNDO_DAYS` (optional, default 14).
- `RESTORE_COOKIE_SECRET`: not new; reuse the existing iron-session secret.

**Critical test scenarios**
- Happy path: author deletes a Moment with two Echoes and three photos; archive row has all of it; live collections have none; files still exist; `purgeAfter` is 180 days on, verifies **AC-1**, **AC-4**, **AC-14**.
- Happy path: Moment author removes someone's Echo; reason is `moment_author_removed_echo`, verifies **AC-2**.
- Failure: live removal throws after the archive write; a second delete finishes and leaves exactly one archive row, verifies **AC-3**.
- Account: delete, then check the Hearth of friends, Circle lists, search and profile show nothing; their Echoes show Former member; sign in refused with the wrong password; right password within 14 days leads to Restore; Restore brings Moments and friendships back, verifies **AC-6** to **AC-9**.
- After `undoUntil` the right password is refused plainly, verifies **AC-7**.
- Restore refused when the author account is deleted, when the Echo's Moment is gone, and when the id is live, verifies **AC-10**.
- `extendPurge` later works, earlier is refused, verifies **AC-11**.
- Leak tests per read path, verifies **AC-13**.
- Auth: another person cannot delete someone else's Moment or Echo, verifies **AC-1**, **AC-2**.

## Build plan

Approach: Skateboard (thinnest usable whole first). The first four steps give Moments and Echoes the full archive and nothing else changes for people; accounts follow.

1. Model and settings: `DeletedItem` model, the four `User` fields, `RETENTION_DAYS` and `ACCOUNT_UNDO_DAYS` in `rules.ts`, new error codes and messages, index script update, satisfies **AC-4**, **AC-15**
2. `retention.ts`: idempotent `archiveMoment` and `archiveEcho` (write, read back, then the remove order in AC-3, with `subjectIds`); remove the file deletes from `deleteMoment` and `deleteEcho` and wire them to archive first; keep the notification erase, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-14**, **AC-18**
3. Admin side data functions in `retention.ts`: `listDeleted`, `getDeleted`, `restoreDeleted` (Moment and Echo, resumable, with the large Moment split), `extendPurge`, satisfies **AC-10**, **AC-11**, **AC-12**, **AC-17**
4. Leak tests for every live read path, satisfies **AC-13**
5. Account deletion data: `deleteAccount` and `finishAccountDeletion` (ordered, idempotent), archive accepted and pending friendships with their pending tag Moment ids, cancel invites, erase caused notifications, account restore (restoring the batch, conditional on `deletedAt`), the `deleted_restorable` sign in result and the plain refusal, `findSessionUser` null for deleted, reserve username and email, satisfies **AC-6**, **AC-7**, **AC-10**, **AC-17**
6. Former member and lookups: one `NOT_DELETED` filter and one shared name helper used by every lookup listed in AC-8 (including the invite and reset paths of AC-16), plus the test that walks every `User.find` and `Friendship.find`, satisfies **AC-8**, **AC-9**, **AC-16**
7. Screens: Delete my account in Settings (password, the plain statement of what is kept and for how long), confirmation email through `src/lib/email.ts`, the Restore my account page and restore cookie, satisfies **AC-6**, **AC-7**
8. Tests for all of the above (including a failed and retried Moment delete, an Echo added mid delete, a partly finished account delete, a repeated restore), `pnpm db:indexes`, a note in `src/lib/data/AGENTS.md`, and the amendment note on spec 0002, satisfies **AC-3**, **AC-13**, **AC-15**, **AC-17**, **AC-18**

## Migration plan

**Strategy**: no migration needed for data (new collection, optional fields); strangler for behavior: step 2 changes the two delete functions only after the archive exists and is tested.
**Phases**:
1. Ship the model and archive with `pnpm db:indexes` run first (the partial unique index must exist before deletes archive).
2. Ship Moment and Echo archiving.
3. Ship account deletion and the screens.
**Rollback**: reverting the commit returns deletes to erasing. Archived rows stay in the collection and can be restored by hand or by the data functions later; nothing is lost. If any account was deleted, keep the `NOT_DELETED` filters in place when rolling back, or deliberately restore those accounts first, because without the filters deleted people appear again and could sign in.
**Risks**: a missed read path that shows a deleted account's name (covered by AC-13 and the shared name helper); a partly finished account delete (the delete is ordered and can be run again); Moments deleted before this ships were already erased and cannot be recovered.

## Consequences

**Positive**:
- Deleted content is kept with who, why and when, which is what the retention rules and a lawful request need.
- No existing screen needs a filter for archived Moments or Echoes, so a missed query cannot leak them.
- Restore and extend work for any item, which features 33 and 34 build on.

**Negative / tradeoffs**:
- Storage grows: archived rows and photo files are kept for at least 180 days.
- The archive copies data, so a restore must handle the case where the world moved on (author deleted, id taken).
- Accounts use a flag, so every lookup of other people must skip deleted accounts; this is the one place a miss can leak.
- A person who asks for erasure cannot have it for the retention period. The screen has to say so plainly.
- Backups made by the database host may hold purged data longer than the retention date (feature 35 must address this).

**Neutral**:
- Amends spec 0002 AC-10 and its delete order: delete now archives instead of erasing, and files are not erased.
- Unfriending and un liking stay plain removals (decided in this spec: not content).
- Features 34 (holds) and 35 (purge) add fields and jobs on this collection.

## Follow-up

- [ ] Ask a lawyer to confirm 180 days for content and accounts, and that a person's erasure request can be answered with "kept for the legal period". Also confirm what to tell the person when an authority forbids telling them.
- [ ] Feature 32 (audit trail) should keep a log line for every delete, restore and extend, kept longer than the content.
- [ ] Notifications sent to a deleted person expire under the existing 90 day TTL, and the ones they caused are erased for good. A lawful request cannot recover them; confirm that is acceptable.
- [ ] Feature 34 adds legal hold fields to `DeletedItem`; feature 35 must also cover database backups.
- [ ] The `src/lib/data/AGENTS.md` and root `AGENTS.md` need a line on the archive and Former member rule (run `/sync` after the build).
- [ ] Add a short "what we keep after you delete" line to the privacy wording when a privacy page exists.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
