# Data layer

## Overview

This folder is the only place that talks to MongoDB for app rules. Server Actions and pages call these functions, and the Mongoose models in `src/models` stay thin. MongoDB does not enforce links between collections, so the rules that do (who may see a Moment, who may be a Companion) live here and are tested here.

## Key files

| File | Owns |
|---|---|
| rules.ts | `LIMITS`, username, password, display name and event date checks, storage key shape |
| errors.ts | `DataError` and the `DataErrorCode` list, plus `isDataError` |
| moments.ts | Share a new Moment (`pinMoment`), read a Moment, the Hearth list |
| keepsakes.ts | Keepsake checks and inserts, matching uploaded objects to declared sizes |
| echoes.ts | Echoes and mentions |
| friends.ts, invites.ts | Circle, friend requests, Circle Key invites |
| tags.ts | Pending tags: tag a person you sent a request to, move them to Companions on accept, drop on decline, cancel or unfriend. Must not import friends.ts or moments.ts (friends.ts calls `onFriendshipChanged`) |
| users.ts, auth-flows.ts, account.ts, password.ts | Sign up, sign in, recovery, password and email changes |
| tokens.ts, throttle.ts | Email link tokens, attempt limits |
| likes.ts, feed.ts | Likes on a Moment (`setLike`), feed post data for the Hearth |
| notifications.ts, notify.ts | Inbox reads, mark read and mark all read; writes (`notify`, once per liker `notifyLike`, `markFriendRequestsRead`). Writers never throw |
| cursor.ts, ids.ts | Stable list cursors, ObjectId parsing |

## Conventions

- Every file starts with `import "server-only"`. Tests swap it for `src/test/server-only.ts` (see `vitest.config.mts`).
- Every function takes the viewer's id first, read from the session. Never trust an id from the browser for "who is asking".
- Fail with `DataError` and a code from `errors.ts`. Add a new code there, and map it to wording in `src/lib/messages.ts`, instead of throwing plain errors.
- Reach the database through `connectDb()` from `src/lib/db.ts` (one cached connection).
- Event dates are strings (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`) shown exactly as given. `eventSortKey` is derived here for sorting.
- Lists use the stable cursor from `cursor.ts`, not page numbers.
- Limits that count every request (not only failures) use `consumeRate` with a key from `throttle.ts` (`lookupKey`, `requestKey`, `resendIpKey`). Their caps live in `THROTTLE` and `INVITE_OPEN_MAX` in `rules.ts`.
- A pending account (`pendingUntil` set, email not confirmed yet) owns nothing and must never show up when one person looks up another. `friends.ts` filters it out in `findUserByUsername`, `requestFriend` and `searchPeople`; do the same in any new lookup of other people. Check a confirmed email with `isEmailConfirmedElsewhere`, never a bare `email` match (the unique index covers confirmed addresses only).
- Use the Moments words from `docs/scope/scope.md` (Moment, Keepsake, Companion, Echo, Circle) in names and messages.

## Gotchas

- Tests run on a real in memory MongoDB (`mongodb-memory-server`). They set `MONGODB_URI` first and then import the module under test dynamically. Storage is replaced with `vi.mock("@/lib/storage")`. Follow `moments.test.ts` when adding tests.
- The first test run may download a MongoDB binary, so it can be slow.
- Indexes are not built on production start. Run `pnpm db:indexes` after changing a model's indexes.

## Related specs

- [0002 Data model](../../../docs/specs/0002-data-model/index.md)
- [0003 Sign in](../../../docs/specs/0003-sign-in/index.md)
- [0005 Friends and invites screens](../../../docs/specs/0005-friends-invites/index.md)
- [0017 Email required at sign up](../../../docs/specs/0017-email-required-sign-up/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
