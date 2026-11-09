# 0011. Notifications inbox, nav badge and like notifications

**Date**: 2026-11-09
**Status**: In Progress

## Summary

This adds the Notifications screen (a list of things that involve you), a count on the bell in the nav, and one new kind of notification: a like on your Moment. The data layer for reading and marking notifications is already built, so most of the work is the screen, the badge and the like rule. A notification becomes read when you tap it, or when you press Mark all read. Looking at the screen never marks anything read.

## Context

Moments already writes notifications for five events (friend request, accepted request, tagged, mentioned in an Echo, new Echo on a Moment you are in). Spec 0002 built the reading side in `src/lib/data/notifications.ts` (`listNotifications`, `countUnread`, `markRead`), and the Notifications item exists in `src/components/shell/nav.ts` but is switched off. Nobody can see these notifications yet.

Three earlier specs left work for this one. Spec 0005 put a request count on Circle "until Notifications replaces it". Spec 0009 added a Hearth section, "You were mentioned in", as a stand in for the inbox. Spec 0010 added likes and said "likes create no notification" (AC-10) until this inbox was designed.

The group is small and private, so the inbox must stay quiet and honest: the number on the bell has to match what the list shows, and a person must never be shown the title of a Moment they can no longer read. Workspace: one app, web, installable on iPhone. No regulated data.

## Requirements

**User stories**:
- As a person in a Circle, I want a bell that shows how many things are new so that I notice when someone tags me, mentions me, answers my request or likes my Moment.
- As a person with new notifications, I want to open one and land on the right place so that I can respond.
- As a person, I want to clear what I have seen, one at a time or all at once, so that the bell goes quiet.
- As a Moment's author, I want to know when a friend likes it so that I feel the Moment was seen.

**Acceptance criteria** (the contract, each criterion is IDed and independently checkable):
- **AC-1**: The Notifications destination is on in the nav: a bell item in the top bar from 768px, and a bell tab in the phone tab bar, linking to `/notifications`. The page needs sign in, like the other signed in pages.
- **AC-2**: The bell shows the viewer's unread count, hidden at 0 and shown as `9+` above 9. The count is part of the link's accessible name, for example "Notifications, 3 unread". The Circle request badge from spec 0005 stays as it is and counts requests only. A pending friend request counts in both.
- **AC-3**: The inbox lists the viewer's notifications newest first, 20 per page, with a Load more button that continues from the last row (the existing stable cursor). Each row shows an unread dot, one plain sentence, and a time. For screen readers an unread row's name starts with "Unread:", for example "Unread: Sam liked Beach day, 2 h ago". The time reads "just now" under 60 seconds (also for a time in the future), then "N min ago" under an hour, "N h ago" under a day, and "1 day ago" or "N days ago" (24 hour blocks) up to 7 days. After that it is a short date (day and month) in the viewer's own locale, with the year only when it is not this year. The text is worked out when the page loads and does not update while the page stays open.
- **AC-4**: The sentences and where each row goes (stored type in brackets):
  - friend request (`friend_request`): "{name} sent you a friend request" → `/circle#requests`
  - accepted (`friend_accepted`): "{name} accepted your friend request" → `/circle`
  - tagged (`tagged_companion`): "{name} tagged you in {title}" → `/moments/{id}`
  - mentioned (`mentioned_echo`): "{name} mentioned you in an Echo on {title}" → `/moments/{id}#echoes`
  - new Echo (`new_echo`): "{name} added an Echo to {title}" → `/moments/{id}#echoes`
  - like (`liked_moment`): "{name} liked {title}" → `/moments/{id}`
  - When the title is not available (AC-5) the sentence says "a Moment", for example "Sam liked a Moment".
- **AC-5**: A Moment title and link show only if the viewer can still read that Moment (spec 0002 AC-12). If they cannot, the row uses "a Moment" in place of the title, is not a link, and is a button that only marks the row read. Someone who has left or whose name is missing shows as "Someone".
- **AC-6**: Tapping a row marks that row read and then follows its link. Marking does not hold up the navigation, so the bell may show the old count for one page load. If marking fails the row simply stays unread. Opening the inbox marks nothing read.
- **AC-7**: A Mark all read button is shown while the unread count is above 0. The page passes the server's unread count to the list; the list lowers it when a row is tapped and sets it to 0 after Mark all read, and never derives it from the loaded rows. Mark all read marks every unread notification of the viewer as read, including rows not loaded yet and rows that arrived after the page loaded, updates the bell, and says "All notifications marked read" in a polite live region (a hidden message screen readers speak).
- **AC-8**: When a friend likes a Moment, its author gets one "like" notification. A person gets at most one like notification per liker per Moment: liking again, unliking, or unliking then liking again adds nothing, and an unlike removes nothing. Nobody is notified of their own like. A like that fails (no access, rate limit) creates no notification. Because notifications expire after 90 days (AC-9), a like after the old row has expired notifies again.
- **AC-9**: Deleting a Moment deletes its like notifications, as it already does for the other types (spec 0002 AC-10). Like notifications expire after 90 days like the rest.
- **AC-10**: The unread count is read on each signed in page load and refreshed after any action that changes it. There is no timer or live push. Others' events show on the next page load.
- **AC-11**: The inbox has a loading skeleton, an empty state ("Nothing yet. When a friend tags you, mentions you or likes your Moment, you will see it here."), and a Load more error that keeps the rows already shown and offers Try again.
- **AC-12**: Each row is one control with a 44px minimum height, reachable and usable by keyboard, with unread shown by text and a dot, never by colour alone. It works at 360, 768 and 1280px wide.
- **AC-13**: A viewer can only read and mark their own notifications. The viewer always comes from the session. Ids that are not theirs are ignored.
- **AC-14**: The Hearth "You were mentioned in" section (spec 0009) is unchanged. It is a lasting way back to a Moment, which an expiring, readable notification is not.
- **AC-15**: When a friend request is dealt with, its notification stops counting. Accepting, declining, cancelling (by the sender) or unfriending marks the recipient's `friend_request` notifications for that pair as read. A new request after a decline starts from nothing, so it is the only unread request row for that pair.

## Options considered

### Option 1: Build on the existing data layer, tap to read, like notifications kept once per liker (chosen)

Turn on the nav item, add the `/notifications` page and three small actions, add one notification type, and keep the Circle badge.

**Pros**:
- Reuses everything built in spec 0002, so the new code is mostly screen work.
- The badge always equals the list (same rows, no hidden filter).
- Like notifications cannot be spammed: one row per liker per Moment.

**Cons**:
- A pending friend request counts on both Circle and the bell.
- A kept like row still says "liked" after an unlike.

### Option 2: Open the inbox marks everything on screen read

Mark the first page read when it loads.

**Pros**:
- No tapping needed, and the bell clears fast.

**Cons**:
- You lose what was new the moment you look, and a read happens even if you saw only the top.

### Option 3: Group like rows ("Sam and 2 others liked X")

One row per Moment for likes.

**Pros**:
- Quieter for popular Moments.

**Cons**:
- Needs grouping rules for read state, cursors and unread counts. Not worth it for a small group where likes are few.

## Decision

**Chosen option**: Option 1: Build on the existing data layer, tap to read, like notifications kept once per liker.

Add the inbox screen at `/notifications`, a bell count of unread rows, tap to read plus Mark all read, and a `liked_moment` notification created once per liker per Moment.

## Rationale

The data layer, the 90 day expiry, the title access check and the cursor already exist (Context), so the cheapest correct path is to build only the screen, the count and the like rule. Tap to read keeps the bell honest: with a very small group, a person often opens the inbox, sees three rows and acts on one, and expects the other two to still count. Keeping the Circle badge costs a small repeat of a pending request, but a request is something you must act on and Circle is where you do it, so removing that signal would hide the one thing that needs an answer. The engineer chose these over opening to mark read and over removing the Circle badge, and the recommendation agreed.

For likes, one row per liker per Moment, kept after an unlike, was chosen over "unlike removes it". Removing would let someone flip a like on and off to add a fresh unread row each time (capped only by the 60 per 15 minutes like limit). Keeping it is simpler, needs no delete, and a stale "liked" line is harmless in a private family group. Grouping likes was rejected because it needs grouping rules for read state and cursors.

## Feature design

**Data model sketch** (changes only; the rest is spec 0002):
- `notifications.type` gains `liked_moment`. A like row has `recipientId` the Moment's author, `actorId` the liker, `momentId` the Moment, and no `echoId` or `friendshipId`.
- New unique index on `{recipientId, actorId, momentId}` with `partialFilterExpression: { type: "liked_moment" }`. It makes the once per liker rule hold even when two likes arrive together.
- Existing indexes are unchanged (inbox `{recipientId, createdAt, _id}`, 90 day TTL, `momentId` and `echoId` for cascades).
- Run `pnpm db:indexes` after the model change.

**State transitions**: a notification is unread (`readAt` empty) then read (`readAt` set). There is no way back to unread.

**API surface** (Server Actions in `src/app/actions/notifications.ts`; the viewer comes from the session):
| Action | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|
| `loadNotificationsAction` | `cursor: string` (req) | `{ status: "ok", notifications, nextCursor }` | session | `signed_out`; `error` with a fixed message from `src/lib/messages.ts` (also for a bad or forged cursor, which `decodeCursor` rejects) |
| `markReadAction` | `id: string` (one row from a tap) | `{ status: "ok" }` | session | `signed_out`; failure ignored by the caller |
| `markAllReadAction` | none | `{ status: "ok", marked: number }` | session | `signed_out`; `error` with a fixed message from `src/lib/messages.ts` |

Refresh: `markReadAction` and `markAllReadAction` call `revalidatePath("/", "layout")` (as `circle.ts` does) so the bell updates. `loadNotificationsAction` revalidates nothing. The list keeps its own state after first render: a tap marks its own row read, Mark all read marks every held row read, and props from a refresh never reset it.

Data layer additions (`src/lib/data`): `markAllRead(viewerId)` in `notifications.ts` (one `updateMany` on `{recipientId, readAt: null}`), and `notifyLike(authorId, likerId, momentId)` in `notify.ts` (an upsert whose filter includes `type: "liked_moment"`, with `$setOnInsert`; it never throws, treats a duplicate key error (code 11000) as "already there", and skips when author equals liker). Friend request clearing (AC-15): a `markFriendRequestsRead(recipientId, actorId)` helper in `notifications.ts`, called from `respondFriend`, the accept path of `requestFriend`, cancel and unfriend in `friends.ts`. `setLike` calls `notifyLike` after a successful like. `markRead` and `listNotifications` stay as they are, with the `liked_moment` type added to the view type.

Pages and components:
- `src/app/(app)/notifications/page.tsx`: server page, `verifySession`, reads the first page and the unread count, Suspense skeleton, `PageContainer width="feed"`.
- `src/components/notifications/`: `NotificationList` (client: holds appended pages, local read state, the unread count, Load more, Mark all read, live region), `NotificationRow` (sentence, dot, `RelativeTime`), and a small `RelativeTime` client component (like `LocalDate`, `src/components/auth/local-date.tsx`, with `suppressHydrationWarning`). The skeleton is 5 rows and only the list part suspends.
- `src/components/shell/nav.ts`: set the Notifications item `enabled: true`. `navLabel` takes the item's wording: "requests waiting" for Circle, "unread" for Notifications, giving "Notifications, 1 unread" and "Notifications, 12 unread" (the real number, even when the badge shows `9+`). `nav-links.tsx` wraps every item that has a badge, not only `/circle`.
- `src/lib/nav-badges.ts`: returns `{ "/circle": requests, "/notifications": unread }`.

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Bell badge | unread count | `countUnread(sessionUserId)` in `getNavBadges` |
| Inbox row | sentence wording and target | notification `type`, `momentId`, `friendshipId`, per the AC-4 table |
| Inbox row | actor name | `users.displayName` by `actorId`, looked up by `listNotifications`; "Someone" when missing |
| Inbox row | Moment title, link | `readableTitles` in `listNotifications`; absent when the viewer cannot read the Moment |
| Inbox row | time | `createdAt` column; the relative text and the date use the browser clock and locale (client `RelativeTime`) |
| Inbox row | unread | `readAt` empty on the row |
| Load more | next page | the `nextCursor` string returned with the previous page |
| Mark all read | which rows | all rows with `recipientId` the session user and `readAt` empty |
| Like notification | recipient | `moment.authorId` (already loaded by `findReadableMoment` in `setLike`) |
| Like notification | actor and Moment | the session user and the `momentId` input of `setLike` |
| Like notification | created time | `new Date()` at write time |

**Key invariants**:
- Notifications are written only by `notify` and `notifyLike`, which never throw and never notify the author of their own action.
- At most one `liked_moment` row per recipient, liker and Moment (the unique index).
- The unread count and the list read the same rows, so they always agree, including rows whose Moment is no longer readable.
- A Moment title is returned only after the read access check.

**Security model**: every read and write uses the session user. Ids sent from the browser are used only to pick among the viewer's own rows (`recipientId` is always in the filter), so a guessed id changes nothing. The cursor is validated by `decodeCursor`. No regulated data. Nothing about content or ids is logged; failures log the error type only. Reading list and count are cheap indexed reads, so no new rate limit; like creation is already inside the like limit (spec 0010 AC-10).

**Configuration required**: none.

**Critical test scenarios** (each maps to an acceptance criterion):
- Happy path: a friend likes a Moment, the author sees one "liked" row and a bell count of 1, taps it, lands on the Moment, the bell clears, verifies **AC-2**, **AC-4**, **AC-6**, **AC-8**
- Dedupe: like, unlike, like again, and two parallel likes leave exactly one row, verifies **AC-8**
- Own like: the author liking their own Moment creates nothing, verifies **AC-8**
- Failed like (rate limited, not allowed) creates nothing, verifies **AC-8**
- Paging: 25 rows show 20, Load more shows 5, no duplicates, verifies **AC-3**
- Unreadable Moment: after the viewer loses access, the row says "a Moment", has no link, and still marks read and counts, verifies **AC-5**
- Mark all read marks unread rows beyond the loaded page, and leaves other people's alone, verifies **AC-7**, **AC-13**
- Accept, decline, cancel and unfriend mark the friend request notification read; a new request after a decline gives one unread row, verifies **AC-15**
- Opening the page leaves the count unchanged, verifies **AC-6**
- Deleting a Moment removes its like rows, verifies **AC-9**
- Empty state, Load more error keeping rows, keyboard use, 360/768/1280 layout, verifies **AC-1**, **AC-11**, **AC-12**
- Hearth "You were mentioned in" still shows, verifies **AC-14**

## Build plan

Approach: **Skateboard** (project default). First a person can see and clear what is new, then likes join in, then the rest.

1. Data: add `liked_moment` to the model and view types, the unique partial index, `notifyLike`, call it from `setLike`, and `markAllRead`. Tests on the in memory database for dedupe, own like, failed like, and cascade. Run `pnpm db:indexes` and update `indexes.test.ts`. Also mark friend request notifications read when a request is accepted, declined, cancelled or the friendship ends (`markFriendRequestsRead`, with a test). Satisfies **AC-8**, **AC-9**, **AC-13**, **AC-15**
2. Badge and nav: turn on the Notifications item, return the unread count from `getNavBadges`, generalise `navLabel` and `NavLinks` for two badges, update `nav.test.tsx`. Satisfies **AC-1**, **AC-2**, **AC-10**
3. Inbox page: the route, row and sentences, targets, `RelativeTime`, the unread dot, tap to read through `markReadAction`, the no access button row. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-12**
4. Paging, Mark all read and states: `loadNotificationsAction`, Load more and its error, `markAllReadAction`, the live region, the skeleton and the empty state. Satisfies **AC-3**, **AC-7**, **AC-11**
5. Tests and checks: component tests for rows, list and badge text, action tests, the Hearth section check, manual checks at 360, 768 and 1280 and a keyboard pass. Satisfies **AC-1**, **AC-2**, **AC-12**, **AC-14**

## Consequences

**Positive**:
- Every event that already creates a notification becomes visible.
- Authors learn when their Moment is liked.
- The bell and the list always match.

**Negative / tradeoffs**:
- A pending friend request counts on both Circle and the bell until it is dealt with, then both clear (AC-15).
- A kept like row can say "liked" after the person unliked.
- The count costs one indexed read on each signed in page load, as the Circle badge already does.
- Counts and rows are not live, so a new notification shows on the next page load.
- A busy Moment could add many like rows, since likes are not grouped.

**Neutral**:
- Spec 0010 AC-10 ("Likes create no notification") is changed by this spec. Spec 0002 AC-12 gains the like event. Both are edited with this spec.
- The phone tab bar has five items. Adding Lifeline later makes six, which needs a layout check then.

## Follow-up

- [ ] Run `pnpm db:indexes` after the model change (the unique like index must exist before release).
- [ ] When Lifeline is enabled, check the six item tab bar at 360px wide.
- [ ] Decide later whether web push is wanted (spec 0008 follow up). This spec adds no service worker.
- [ ] Revisit grouping likes only if a real Moment collects many likes.
- [ ] Spec 0005 follow up "retire the badge": decided here to keep the Circle badge.
- [ ] Spec 0009 follow up "Hearth mentioned section": decided here to keep it.
