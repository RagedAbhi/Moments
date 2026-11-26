# 0021. Soft delete and the retention clock: rationale

## Context

> ⚠️ Premise note: you first asked for a 3 to 6 month keep period. The India IT Rules 2021 (rule 3(1)(g) and (h)) point to at least 180 days (about 6 months) for removed content and account data, and the DPDP Rules 2025 point to one year for logs. So this spec uses 180 days as the default for content and accounts, keeps it per item so it can be extended, and leaves the one year log question to feature 32. This is a plan, not legal advice; see Follow-up.

Moments is a small private app, but it holds family photos and words. Today a delete erases the Moment, its Echoes, its Keepsake rows and its photo files straight away (spec 0002 AC-10). There is no account deletion at all. Nothing records who deleted what, so the app cannot answer "what was deleted, by whom, and when" for an authority, and it cannot undo a mistake.

The rules to meet: removed content and account data must be kept for a period before it is erased for good; the keep period can be extended when an authority asks; people must still see their delete take effect at once; private photos must stay private. The app has one developer, one MongoDB database and one private bucket, so the answer must be simple to run.

Existing facts that shape the choice: most screens read Moments and Echoes through many separate queries (Hearth, Journal, Search, profiles, likes, mentions, notifications). Echoes, tags and likes point at people by id, and people lookups already skip pending accounts in a few named places. Names fall back to "Someone" when a user row is missing.

## Options considered

### Option 1: Archive collection for Moments and Echoes, in place flag for accounts

On delete, a full copy of the Moment (with its Echoes and Keepsake rows) or the Echo goes into a `DeletedItem` collection, then the live rows are removed. Accounts stay in place with `deletedAt` fields, because other people's data points at them.

**Pros**:
- Every existing read path stays unchanged, so nothing can leak by a missed filter.
- One simple place for the admin console, holds and the purge to look at.
- Restore is a copy back with the same ids.

**Cons**:
- Data is copied, not just marked; a restore has to deal with a changed world.
- Accounts need filters in lookups of other people (the one remaining leak risk).
- Two mechanisms (archive and flag) to explain.

### Option 2: Mark everything deleted in place (`deletedAt` on every collection)

Add `deletedAt` to Moment, Echo, Keepsake and User, and filter it in every read.

**Pros**:
- Smallest data change; restore is clearing a date.
- One mechanism for everything.

**Cons**:
- Every query that touches Moments or Echoes must filter, and one missed query shows a deleted Moment to people. That is a privacy failure with real harm.
- Unique indexes, counts and likes arrays all need care.

### Option 3: Keep everything in the live collections and only hide it in the UI

**Pros**:
- No new data at all.

**Cons**:
- Not a delete at all as far as the server goes; any API or search can still return it. Rejected as unsafe.

## Rationale

Option 1 wins because the dominant risk is showing deleted private content, and Option 2 puts that risk on every present and future query. Moving the content out of the live collections makes "deleted means unreachable" true by construction, which fits a one developer app where a missed filter is likely over time. Accounts cannot be moved, because Echoes, tags and likes by other people keep pointing at the person and your choice was that those stay shown as Former member. For accounts there are only a few lookups of other people to guard, and they already exist for pending accounts, so the extra guard is small and testable (AC-13).

RECOMMEND items settled here: the partial unique index (`active: true`) to keep one live archive row per item, which makes a retried delete safe without transactions; archive then remove (never the reverse) so a crash leaves a copy and not a loss, the same instinct as the existing "Moment disappears first" order; a 10 minute restore cookie instead of a token email, because the person has just proved the password and an email round trip adds failure cases; deleting the notifications a deleted person caused so their name does not appear in others' inboxes. Runner up for the crash safety question: MongoDB transactions, which need a replica set and add no benefit for the order chosen.

## Evidence: where deletes happen today

- `deleteMoment` in `src/lib/data/moments.ts` removes the Moment, Echoes, Keepsakes, notifications, then the files.
- `deleteEcho` in `src/lib/data/echoes.ts` removes the Echo, its Keepsakes, notifications, then the files.
- `unfriend` and decline in `src/lib/data/friends.ts` remove the friendship row (stays a plain removal).
- Likes are an array on the Moment (stays a plain removal).
- Pending account clean up (`users.ts`) and expired tokens are not content and are not touched.
- Name lookups with the "Someone" fallback: `moments.ts` (three places), `feed.ts`, and Echo lists. These move to one helper that returns Former member for deleted accounts.
