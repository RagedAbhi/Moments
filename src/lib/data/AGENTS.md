# Data layer

## Overview

This folder is the only place that talks to MongoDB for app rules. Server Actions and pages call these functions, and the Mongoose models in `src/models` stay thin. MongoDB does not enforce links between collections, so the rules that do (who may see a Moment, who may be a Companion) live here and are tested here.

## Key files

| File | Owns |
|---|---|
| rules.ts | `LIMITS`, username, password, display name and event date checks, R2 key shape |
| errors.ts | `DataError` and the `DataErrorCode` list, plus `isDataError` |
| moments.ts | Pin a Moment, read a Moment, the Hearth list |
| keepsakes.ts | Keepsake checks and inserts, matching uploaded objects to declared sizes |
| echoes.ts | Echoes and mentions |
| friends.ts, invites.ts | Circle, friend requests, Circle Key invites |
| users.ts, auth-flows.ts, account.ts, password.ts | Sign up, sign in, recovery, password and email changes |
| tokens.ts, throttle.ts | Email link tokens, attempt limits |
| notifications.ts, notify.ts | Notification reads and writes |
| cursor.ts, ids.ts | Stable list cursors, ObjectId parsing |

## Conventions

- Every file starts with `import "server-only"`. Tests swap it for `src/test/server-only.ts` (see `vitest.config.mts`).
- Every function takes the viewer's id first, read from the session. Never trust an id from the browser for "who is asking".
- Fail with `DataError` and a code from `errors.ts`. Add a new code there, and map it to wording in `src/lib/messages.ts`, instead of throwing plain errors.
- Reach the database through `connectDb()` from `src/lib/db.ts` (one cached connection).
- Event dates are strings (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`) shown exactly as given. `eventSortKey` is derived here for sorting.
- Lists use the stable cursor from `cursor.ts`, not page numbers.
- Use the Moments words from `docs/scope/scope.md` (Moment, Keepsake, Companion, Echo, Circle) in names and messages.

## Gotchas

- Tests run on a real in memory MongoDB (`mongodb-memory-server`). They set `MONGODB_URI` first and then import the module under test dynamically. R2 is replaced with `vi.mock("@/lib/r2")`. Follow `moments.test.ts` when adding tests.
- The first test run may download a MongoDB binary, so it can be slow.
- Indexes are not built on production start. Run `pnpm db:indexes` after changing a model's indexes.

## Related specs

- [0002 Data model](../../../docs/specs/0002-data-model/index.md)
- [0003 Sign in](../../../docs/specs/0003-sign-in/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
