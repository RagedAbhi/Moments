# 0002. Model people, friendships, Moments, Echoes and Keepsakes as linked MongoDB collections

**Date**: 2026-11-06
**Status**: Accepted

## Summary

Moments keeps its data in nine small MongoDB collections that point to each other by id. People have real accounts (username and password). Each person has a Circle, which is simply their list of accepted friends. A Moment is private to the people who were there (its Companions), and Echoes, Keepsakes, invites and notifications hang off it. MongoDB does not enforce the links between collections, so this spec also lists the rules the app code must check and test. Building this once means Pin a Moment, Echoes and Lifeline can all be built without reshaping the data.

## Requirements

**User stories**:
- As a person, I want my own account with a username and password so that my Moments are mine, even if I have no friends in the app yet.
- As a person, I want to send friend requests and have friends accept, so that only people I agreed to can be tagged.
- As a person, I want to pin a Moment and tag friends as Companions, so that only the people who were there can see it.
- As a Companion, I want to add my own Echo (text, with optional photos) and mention friends in it, so that the story has everyone's side.
- As a person, I want to invite someone who is not in the app with a link, so that they join and are my friend straight away.
- As a person, I want to be told when something involves me (a request, a tag, a mention, a new Echo).

**Acceptance criteria** (the contract, each independently checkable):
- **AC-1**: A username is unique, ignoring case, 3 to 24 characters from `a-z`, `0-9` and `_`. A second account with the same username in any casing is refused.
- **AC-2**: A person with no friends can create a Moment and read it back. Nobody else can read it.
- **AC-3**: A Moment requires a title and an event date (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`, a real calendar date, year 1850 to 2100). Story and place are optional. It stores a derived sort date. A Moment may have zero Keepsakes.
- **AC-4**: Every Companion other than the author must be an accepted friend of the author when the Moment is pinned. The author is always a Companion. Anyone else is refused.
- **AC-5**: A friend request becomes a friendship only when the other person accepts. Two people can never have more than one friendship row. If both send a request at the same time, they end up with one accepted friendship. Declining or unfriending deletes the row and leaves existing Moments and Echoes unchanged.
- **AC-6**: An Echo requires text and may have Keepsakes. Only a Companion of that Moment can add one. Every mention must be an accepted friend of both the Echo author and the Moment author. Duplicate mentions are dropped and mentioning yourself is refused.
- **AC-7**: A person can read a Moment only if they are a Companion or are mentioned in one of its Echoes. Anyone else gets "not found", the same as for a Moment that does not exist. A "Mentioned in" list shows the Moments someone was mentioned in, so they never depend on a notification to find one.
- **AC-8**: The Hearth lists Moments where the viewer is a Companion, newest pinned first, 20 per page, with a cursor so paging is stable while new Moments arrive.
- **AC-9**: Lifeline for a person lists Moments, oldest to newest by event date, where that person and the viewer are both Companions (for yourself: all your Moments). A Moment dated only `1998` sorts as the start of 1998 and shows under 1998.
- **AC-10**: Deleting a Moment (author only) also deletes its Echoes, its Keepsake rows and its files in R2. Deleting an Echo (its author only) deletes its Keepsakes and files, and the people it mentioned lose access unless another Echo also mentions them. Deleting either also deletes the notifications that point at it.
- **AC-11**: An invite link works once, for 7 days, and can be cancelled by its inviter. Signing up through it creates the account and an accepted friendship with the inviter. A used, cancelled or expired link is refused with a clear reason, including "expired" for up to 30 days after expiry.
- **AC-12**: Notifications are created for: friend request received, friend request accepted, tagged as a Companion, mentioned in an Echo, new Echo on a Moment you are in, and (added by spec 0011) a like on your Moment. One person gets at most one notification per Echo. They can be marked read and expire after 90 days. The inbox shows a Moment title only if the viewer can still read that Moment.
- **AC-13**: After 5 failed sign in attempts in 15 minutes from one IP address, or against one username, further attempts are refused until the attempts expire. The attempt rows delete themselves.
- **AC-14**: Passwords are stored only as a salted hash. Changing a password signs out the person's other devices but keeps the device they changed it on signed in.
- **AC-15**: A person can add an email address, which must be unique and verified (by a link sent to it) before it can be used. A verified address can request a password reset link, and the link lets them choose a new password, which also signs out their other devices.
- **AC-16**: Every query for the Hearth, Lifeline, "Mentioned in", an Echo list, a Moment's Keepsakes, the friend list and the notification inbox uses an index (checked once with `explain`).
- **AC-17**: A Keepsake's R2 key must start with the id of the Moment (or Echo) it is saved to, and no key can be saved twice. A key belonging to another Moment is refused.

## Decision

**Chosen option**: Option 1: Separate collections linked by ids, with the rules enforced in application code

Store people, friendships, Moments, Echoes, Keepsakes, invites, notifications and the short lived security collections as separate MongoDB collections, and put every cross collection rule in one tested module.

**Implementation skills**: `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`)

## Feature design

**Data model sketch** (all `_id` are ObjectId; "FK" means a stored id the database does not check):

**users**
| Field | Type | Rules |
|---|---|---|
| `username` | string | required, **unique**, lowercase, AC-1 |
| `displayName` | string | required, 1 to 40 characters |
| `passwordHash` | string | required, argon2id string (see Settled calls) |
| `sessionVersion` | int | default 0, bumped on password change or reset |
| `email` | string | optional, lowercase, unique when present |
| `emailVerifiedAt` | Date | optional |
| `colour`, `emoji` | string | optional personal marks |
| `avatar` | `{key, thumbKey}` | optional, upload flow comes later |
| `createdAt`, `lastSeenAt` | Date | `lastSeenAt` updated on sign in |

**friendships** (the Circle)
| Field | Type | Rules |
|---|---|---|
| `userIds` | [FK users] | exactly 2, sorted ascending |
| `pairKey` | string | the two ids joined with `:`, **unique** |
| `requesterId` | FK users | one of `userIds` |
| `status` | `pending` or `accepted` | |
| `createdAt`, `respondedAt` | Date | |

**moments**
| Field | Type | Rules |
|---|---|---|
| `title` | string | required, up to 120 |
| `story` | string | optional, up to 5000 |
| `eventDate` | string | required, `YYYY` / `YYYY-MM` / `YYYY-MM-DD` |
| `eventSortKey` | Date | derived from `eventDate` (first day of the period, UTC), stored so it can be indexed |
| `place` | string | optional, up to 120 |
| `authorId` | FK users | required |
| `companionIds` | [FK users] | 1 to 30, unique, includes `authorId` |
| `createdAt` | Date | no `updatedAt`: Moments cannot be edited in Release 1 |

`_id` is created by the server before photos upload, so R2 keys can contain it. The row is written only when the Moment is saved. There is no draft state.

**echoes**: `momentId` FK, `authorId` FK, `text` (required, up to 2000), `mentionIds` [FK users, up to 10, no duplicates, never the author], `createdAt`. `_id` is reserved by the server before photos upload, like a Moment's.

**keepsakes**: `momentId` FK (always set), `echoId` FK (null for the Moment's own photos), `uploaderId` FK, `key` (**unique**), `thumbKey` (R2 object keys), `width`, `height`, `bytes` (ints), `caption` (optional, up to 200), `createdAt`. Key shapes: `moments/<momentId>/<uuid>.jpg` for the Moment's own, `moments/<momentId>/echoes/<echoId>/<uuid>.jpg` for an Echo's, each with a `-thumb` twin.

**invites**: `tokenHash` (**unique**; the link carries the raw token, only its SHA 256 hash is stored), `inviterId` FK, `createdAt`, `expiresAt` (7 days), `usedById` FK, `usedAt`, `cancelledAt`. The row is deleted 30 days after `expiresAt`.

**notifications**: `recipientId` FK, `type` (`friend_request`, `friend_accepted`, `tagged_companion`, `mentioned_echo`, `new_echo`, `liked_moment`), `actorId` FK, `momentId?`, `echoId?`, `friendshipId?`, `readAt`, `createdAt` (TTL 90 days).

**emailTokens**: `userId` FK, `purpose` (`verify` or `reset`), `tokenHash`, `expiresAt` (TTL).

**loginAttempts**: `key` (`ip:<address>` or `user:<username>`), `at` (TTL 15 minutes).

**Relationships**
```
users 1 ──< moments            (authorId)
users N ──< moments            (companionIds, N:M by id array)
users N ──< friendships >── N users   (userIds, pairKey unique)
moments 1 ──< echoes           users 1 ──< echoes (authorId, mentionIds)
moments 1 ──< keepsakes        echoes 0..1 ──< keepsakes
users 1 ──< invites, notifications, emailTokens
```

**Indexes** (what each answers, so none are guesses)
| Collection | Index | Answers |
|---|---|---|
| users | `username` unique | sign in; refuse duplicates; exact username lookup for friend requests and tags |
| users | `email` unique, only where it is a string | email lookup for reset; refuse duplicates |
| friendships | `pairKey` unique | one friendship per pair; check "are we friends" |
| friendships | `{userIds, status}` | my accepted friends; my pending requests |
| moments | `{companionIds, createdAt:-1, _id:-1}` | the Hearth |
| moments | `{companionIds, eventSortKey:1, _id:1}` | Lifeline |
| echoes | `{momentId, createdAt:1}` | a Moment's Echoes in order |
| echoes | `{momentId, mentionIds}` | "may this person read this Moment because they were mentioned" |
| echoes | `{mentionIds, createdAt:-1}` | the "Mentioned in" list |
| keepsakes | `{momentId, _id:1}` | a Moment's photos in order; find all to delete |
| keepsakes | `key` unique | refuse a key saved twice |
| invites | `tokenHash` unique; `expiresAt` TTL (30 days after expiry) | redeem a link; auto remove old rows |
| notifications | `{recipientId, createdAt:-1}`; `createdAt` TTL 90 days | the inbox; auto remove old ones |
| emailTokens | `tokenHash`; `expiresAt` TTL | redeem a token; auto remove expired |
| loginAttempts | `{key, at}`; `at` TTL 900 seconds | count recent failures; auto remove |

**State transitions**
- friendship: (none) → `pending` → `accepted`. Decline, cancel and unfriend delete the row. If B requests A while A's request to B is `pending`, the request is treated as accepting it.
- invite: created → used, or cancelled, or expired. Any of these is final.

**Domain functions** (server only, in `src/lib/data/`; called from Server Actions and route handlers, whose HTTP shape the feature specs set). Every function first reads the viewer id from the session.

| Function | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|
| `createUser` | username, displayName, password, inviteToken? | user id | public, throttled | username taken, bad password, invite refused |
| `verifyLogin` | username, password | user id, sessionVersion | public, throttled | wrong credentials, throttled |
| `changePassword` | current, new | new sessionVersion, reissued cookie for this device | signed in | wrong current |
| `setEmail` / `verifyEmail` | address / raw token | token mailed / `emailVerifiedAt` set | signed in / public | address taken, token expired |
| `requestReset` / `resetPassword` | username or verified email / raw token, new password | always the same reply / new sessionVersion | public, throttled | token expired, no verified email |
| `findUserByUsername` | exact username | id, displayName | signed in | not found |
| `requestFriend` / `respondFriend` / `unfriend` | other user id, accept or decline | friendship status | signed in | already friends, no such request |
| `listFriends` | viewer | users | signed in | none |
| `createInvite` / `cancelInvite` | none / invite id | raw token once | signed in | none / not yours |
| `reserveMomentId` / `reserveEchoId` | none / moment id | ObjectId | signed in / Companion | none / not Companion |
| `pinMoment` | id, title, eventDate, story?, place?, companionIds, keepsakes[] | moment | signed in | not a friend, bad date, missing R2 object, key not under this Moment |
| `getMoment` | moment id | moment, echoes, keepsakes | Companion or mentioned | not found |
| `listHearth` | cursor? | 20 moments, next cursor | signed in | bad cursor |
| `listMentionedIn` | cursor? | moments the viewer was mentioned in | signed in | none |
| `listLifeline` | person id | moments grouped by year | signed in | none |
| `addEcho` | echo id, moment id, text, mentionIds, keepsakes[] | echo | Companion | not Companion, mention not a friend of both authors, key not under this Echo, Moment gone |
| `deleteMoment` / `deleteEcho` | id | none | author only | not found |
| `listNotifications` / `markRead` | cursor? / ids | notifications | signed in | none |

**Value sourcing**
| Action | Value produced / displayed | Source |
|---|---|---|
| Every function | Who is asking | session cookie `userId`, then `sessionVersion` compared with `users.sessionVersion` on the server (not in middleware, which cannot reach the database) |
| `pinMoment` | `authorId` | the session user, never an input |
| `pinMoment` | `eventSortKey` | derived from `eventDate`: `Date.UTC(year, month or 1, day or 1)` |
| `pinMoment` | `createdAt` | server clock, UTC |
| `pinMoment` | Keepsake `key`, `thumbKey`, `bytes` | upload step (spec 0001); `bytes` checked with R2 `HeadObject` |
| `pinMoment` | Keepsake `width`, `height` | read in the browser while resizing, sent with the save call |
| `listHearth` | the next page cursor | opaque base64url of `{createdAt, _id}` of the last row; next page is `createdAt < c` or (`createdAt = c` and `_id < id`) |
| `listHearth` | "who was there" names | `moments.companionIds`, then one `users` lookup for those ids |
| `listHearth` | photo URLs | Keepsake `key`, signed by the server after the access check (spec 0001) |
| `listHearth` | "when it happened" text | `eventDate` shown as given, no timezone involved |
| `listLifeline` | the year heading | first 4 characters of `eventDate` |
| `listLifeline` | which Moments are visible | Moments whose `companionIds` contain both the viewer and the person (the viewer alone, for self) |
| `addEcho` | the Echo's notifications | recipients: Moment `companionIds` plus `mentionIds`, minus the author; mentioned wins over new Echo |
| `pinMoment` | `tagged_companion` notifications | every Companion except the author |
| `respondFriend` / `requestFriend` | `friend_accepted` notification | sent to the original requester, including when crossed requests merge |
| Notification inbox | actor name, Moment title | looked up at read time from `users` and `moments`; title shown only after the Moment access check |
| Notification inbox | unread count | count of rows with `readAt` null for the viewer |
| `getMoment` | "may this person read it" | Companion in `companionIds`, or an Echo on this Moment with the viewer in `mentionIds` |
| `createInvite` | `expiresAt` | server clock plus 7 days |
| Throttle | the caller's IP | first entry of `x-forwarded-for` (spec 0001) |
| Date validity | "is this date real" | calendar check only, year 1850 to 2100. Future dates are allowed, so no timezone is needed |

**Key invariants** (the database will not check these; one module owns them and has tests)
- `authorId` ∈ `companionIds`; every other Companion is an accepted friend of the author at pin time.
- Access by mention is never stored on the Moment. It is always read from its Echoes' `mentionIds`, so deleting an Echo removes that access with no extra step.
- A Keepsake's `momentId` exists. If it has an `echoId`, that Echo belongs to the same `momentId`. Its `key` starts with that Moment's (or Echo's) id and is unique. Own photos: at most 15 per Moment. Per Echo: at most 5.
- An Echo author is a Companion of its Moment. Each mentioned person is an accepted friend of both the Echo author and the Moment author when the Echo is written, is not the Echo author, and appears once.
- After inserting an Echo, `addEcho` re-reads the Moment and deletes the Echo if the Moment is gone.
- No Moment or Echo is rewritten when a friendship ends.
- `friendships.userIds` is sorted and `pairKey` is built from it, so the unique index cannot be dodged by swapping the order.
- `eventSortKey` always equals the value derived from `eventDate`.
- A deleted Moment or Echo leaves no Echo, Keepsake or notification row pointing at it.

**Security model**
- Every function except `createUser` and `verifyLogin` needs a valid session. A Moment, Echo or photo is visible only to Companions and mentioned people. A request for anything else answers "not found", so a stranger cannot learn that a Moment exists.
- Photos stay in a private R2 bucket. Signed URLs are made only after the Moment access check, and last 24 hours in stable windows (spec 0001) so browsers can cache them. Someone who loses access can still open an already copied URL for up to a day. This is accepted.
- Passwords are never stored or logged. Invite and email tokens are random, long, and stored only as hashes.
- Friend lookup is by exact username only. There is no browsable list of everyone in the app.
- Sign in and invite redemption are throttled with `loginAttempts` (AC-13).
- Data collected: username, display name, optional email, and the content people choose to add. No compliance regime applies for a private family app, but an email address is personal data and there is no account deletion yet (see Follow-up).

**Settled calls** (made by the architect, not asked):
- **Password hashing:** argon2id, using the `@node-rs/argon2` package (prebuilt binaries, so no build step on Vercel), at least the current OWASP minimum settings, stored as one self describing string. Runner up: Node's built in `crypto.scrypt`, which needs no package.
- **Password rules:** 8 to 128 characters, no composition rules.
- **Keepsake order:** read by `_id` ascending. The server creates all ids for one save in the order the browser sent them. Runner up: an explicit `position` field.
- **Delete order:** collect the R2 keys, delete the database rows (Keepsakes, Echoes, Moment), then delete the R2 files, ignoring failures. A failed file delete leaves an orphan file, which spec 0001 already accepts. Runner up: MongoDB transactions.
- **Mutual requests:** an upsert on `pairKey` decides the race. If it throws a duplicate key error, catch it and retry once as an accept.
- **Throttle:** write a `loginAttempts` row only on a failure. Sign in checks both `ip:` and `user:` keys. Sign up, invite redemption and reset requests check `ip:` only. A successful sign in does not clear rows.
- **Password change:** `changePassword` bumps `sessionVersion` and reissues the cookie for the current device with the new value.
- **Mentions and Companions:** a mention may also be a Companion (no extra notification).
- **Cascade deletes also remove notifications** whose `momentId` or `echoId` points at the deleted row.
- **Invite redeem:** first mark the invite used with a single conditional update (`usedAt` null, not cancelled, not expired). If creating the account then fails, clear `usedAt`. Runner up: a transaction.
- **Invites are for people not yet in the app.** Someone already registered is found by username and sent a friend request. Opening an invite link while signed in shows a message to that effect.
- **Mentions that become Moment access:** a mention gives read access only, as chosen. Mentioned people see the Moment through the notification link, not on their Hearth.
- **Limits:** 30 Companions per Moment, 10 mentions per Echo.
- **Email:** optional and lowercase. Reset works only for a verified address. Without an email there is no self service recovery in this version. The email provider is chosen in the sign in spec, not here.
- **Mongoose:** one schema file per collection in `src/models`, a global cached connection in `src/lib/db.ts` (spec 0001), `autoIndex` off in production, indexes built by a `syncIndexes` script.

**Configuration required**:
- Removed from spec 0001: `CIRCLE_KEY` and `CIRCLE_KEY_VERSION` are no longer needed.
- Kept: `MONGODB_URI`, `SESSION_SECRET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
- Email variables (provider API key and a sender address) depend on the email service, which must be chosen before build task 11. Name them in that decision.

**Critical test scenarios**:
- Happy path: sign up, send a request, accept, pin a Moment tagging that friend, friend adds an Echo mentioning a third friend, the third friend opens it, verifies **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-12**
- Happy path: a person with no friends pins a Moment and reads it back, verifies **AC-2**, **AC-3**
- Failure case: two requests cross at once, one accepted friendship results, verifies **AC-5**
- Failure case: a partial date `1998` sorts before `1998-06-15` and shows under 1998, verifies **AC-9**
- Failure case: an invite used twice, expired, or cancelled is refused, verifies **AC-11**
- Failure case: sixth failed sign in in 15 minutes is refused, and works again after the rows expire, verifies **AC-13**
- Failure case: deleting an Echo that was the only mention removes that person's access, verifies **AC-10**
- Auth/permission: a stranger and a former friend who was never a Companion get "not found" for a Moment, verifies **AC-7**
- Auth/permission: a mentioned person tries to add an Echo and is refused, verifies **AC-6**
- Auth/permission: someone other than the author tries to delete a Moment or Echo, verifies **AC-10**
- Tag a non friend as Companion or in a mention, refused, verifies **AC-4**, **AC-6**
- Index check: run `explain` on the Hearth, Lifeline and inbox queries, verifies **AC-16**

## Build plan

Approach: **Skateboard** (project default). Build the thinnest usable whole first: accounts, Moments and Keepsakes, enough for sign in, Pin a Moment and the Hearth. Friendships follow, then Echoes, then invites and notifications. Every slice adds its collections and indexes only when it is built; the model above is the target.

1. Create the cached connection `src/lib/db.ts` and the `syncIndexes` script, satisfies **AC-16**
2. Write the shared rules module: username normaliser, `eventDate` parser and `eventSortKey` derivation, limits, satisfies **AC-1**, **AC-3**
3. `users` model with the password helper and `sessionVersion`, plus `createUser` and `verifyLogin`, satisfies **AC-1**, **AC-14**
4. `loginAttempts` model and the throttle check, satisfies **AC-13**
5. `moments` and `keepsakes` models with `reserveMomentId`, `pinMoment` (personal Moments only, no Companions yet) including the key prefix and unique key checks, `getMoment`, `listHearth` (with its cursor) and `listLifeline` for yourself, satisfies **AC-2**, **AC-3**, **AC-7**, **AC-8**, **AC-9**, **AC-17**
6. `deleteMoment` with the cascade, satisfies **AC-10**
7. `friendships` model and functions, then extend `pinMoment` to validate Companions and `listLifeline` to other people, satisfies **AC-4**, **AC-5**, **AC-9**
8. `echoes` model, `reserveEchoId`, `addEcho` and `deleteEcho`, the mention rules, mention based access in `getMoment`, and `listMentionedIn`, satisfies **AC-6**, **AC-7**, **AC-10**, **AC-17**
9. `notifications` model, the five triggers, the inbox, and notification cleanup in the cascades, satisfies **AC-12**
10. `invites` model and `createUser` with an invite, satisfies **AC-11**
11. Choose the email service (a decision for you before this task), then `emailTokens`, `setEmail`, `verifyEmail`, `requestReset`, `resetPassword` and `changePassword`, satisfies **AC-14**, **AC-15**
12. Vitest tests for the invariants and access rules, and the `explain` check, satisfies **AC-4** to **AC-7**, **AC-10**, **AC-16**, **AC-17**

## Consequences

**Positive**:
- One model serves every planned feature: private Moments for people with no friends, tagging, Echoes, Lifeline, and invites, with no rebuild.
- Access is one rule (Companion or mentioned) checked in one place.
- Hearth and Lifeline are each a single indexed query on `companionIds`.
- Short lived data (attempts, invites, tokens, notifications) cleans itself with TTL indexes.

**Negative / tradeoffs**:
- MongoDB checks none of the links. Every rule in Key invariants is code that must be written and tested, and a missed check leaves orphaned or leaky data.
- This data is relational (friendships, access, many to many). A relational database would enforce these links itself; the choice of Mongo is kept from spec 0001 and costs more tests here.
- `eventSortKey` is a stored derived value that could drift from `eventDate`. One module writes it and tests cover it.
- Signed photo URLs last 24 hours, so a copied link can outlive lost access by up to a day.
- The email jobs need an email service chosen before they can be built, and sending mail adds one more thing that can fail.
- Deleting a Moment is several writes without a transaction, so a crash midway can leave orphan Keepsake rows or R2 files. The delete order makes the Moment disappear first.
- With accounts, a lost password with no verified email cannot be recovered by the person.
- Without account deletion, there is no way to erase a person's data. This is fine for a private family app but would not meet erasure rules if people outside a trusted group use it.
- Lifeline for another person shows only Moments you share, so it behaves like Crossroads.
- This spec reverses part of 0001 (shared Circle Key, no accounts).

**Neutral**:
- Notifications are in the app only. Phone push can reuse the same table.
- Avatars have a field but no upload flow yet.

## Follow-up

- [ ] Update spec 0001: the Circle Key, `CIRCLE_KEY`, `CIRCLE_KEY_VERSION`, `keyVersion` middleware check and the "no accounts" statements are replaced by accounts. Run `/architect` to supersede or update its auth rows.
- [ ] Run `/scope` to rework the plan: feature 4 "Circle Key entry" becomes sign up, sign in and recovery; a new feature for friends, requests and invites; a notifications feature; Pin a Moment gains Companion picking and private by default; Lifeline (feature 9) now shows Moments you share with that person, and its "done when" needs rewording.
- [ ] Run `/architect sign in` for the account screens and session cookie. It must also choose the email service that build task 11 of this spec needs, and decide how an account without an email can get help.
- [ ] Account deletion and data export are not designed. Decide before inviting people outside the family.
- [x] Decide moderation of unfriending: settled in [0009](../0009-echoes.md): a former friend who was a Companion keeps read access but cannot add new Echoes. That spec also lets the Moment's author delete any Echo, which amends AC-6 and AC-10 here.
- [ ] Orphan cleanup for abandoned uploads (carried over from 0001).
- [ ] Verify the current `@node-rs/argon2` version and the OWASP password settings at build time.
- [ ] Skills not yet in `AGENTS.md`: `vercel-react-best-practices` and `nextjs-app-router-patterns` conventions apply to every file, so they belong in root `AGENTS.md` under `## Agent skills` (`/audit` or `/sync`).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
