# 0016. Profile, Circle search and a minimal look

**Date**: 2026-11-16
**Status**: In Progress

> **Amended by [0017](0017-email-required-sign-up/index.md) on 2026-11-16.** Friend reset is removed, so **Help them back in** is gone from the friend profile menu, which now has only **Unfriend**. This changes **AC-12**, the friend reset row of the actions table, the `canHelp` value on the friend header (and on `listFriends` and `getFriend`), and the matching test, build plan and consequence lines. The old text below stays as history.

## Summary

Moments gets a simpler shape. The top bar holds the logo on the left, and on the right the New Moment button, the theme switch, the bell and your picture; the main places are Hearth, Add and Circle. Your picture opens your profile (your Circle count, the Moments you shared, and the ones you are tagged in). Circle becomes a search box with your pending requests under it, a friend has their own profile, and Invite moves into Settings. The Circle page, New Moment and Settings lose their boxes. There is no new collection; the work is new read queries, one new index and new screens.

## Context

Release 3 redesigned the shell as a top bar with Hearth, Circle, Notifications and Settings in the centre, New Moment and an account menu on the right (spec 0012). Feature 18 and feature 20 both stalled on one open question: the app has no profile screen. Circle is also three stacked boxes (Your Circle with a separate Find by exact username form, Pending requests, Invite someone). Settings and New Moment use the same boxed look.

Today a person can be found only by typing a full username and pressing Find (spec 0005 AC-2). There is no list of everyone to browse. Moments have an `authorId` and a `companionIds` list that includes the author. A Moment is readable only by its Companions. Unfriending leaves a former friend read access to Moments they were already in.

This spec decides the profile, the navigation, the Circle search and the minimal look together, because each one depends on the others.

## Requirements

**User stories**:
- As a member, I tap my picture and see how many people are in my Circle, the Moments I shared, and the Moments I am tagged in.
- As a member, I type in one search box and see people appear, then add them or open their profile.
- As a member, I open a friend and see only the Moments they shared that include me, and the Moments we are both in.

**Acceptance criteria**:
- **AC-1**: Signed in pages show Hearth, Add (an icon) and Circle as the main places. On 768px and wider Hearth and Circle sit in the centre of the top bar and New Moment is the button on its right, as before (icon only under 1024px). Below 768px all three sit in the bottom tab bar, with New Moment drawn as the raised primary tab, as before.
- **AC-2**: The logo link is top left at every width. The top right holds, in order, the New Moment button (768px and wider), the theme switch (768px and wider), the Notifications bell with its unread badge, and your picture. Below 768px it holds the bell and your picture only, and the theme switch is not in the top bar (it is in Settings).
- **AC-3**: The top bar has no account menu. Settings is reached from the gear that replaces your picture on the profile page, and Sign out and Invite are in Settings.
- **AC-4**: Your picture opens `/profile`. It shows your name, @username, and "N people in your Circle" (N is the count of accepted friends, singular "1 person" for one, "No one in your Circle yet" for zero). On this page the picture in the top bar becomes a Settings gear that opens `/settings` (there is no second gear in the page).
- **AC-5**: `/profile` has two tabs: **Shared by you** (Moments you authored) and **Tagged in** (Moments you are a Companion of that someone else authored). Shared by you is the default. The tab is kept in `?tab=` so a refresh or a link keeps it. Each tab is a photo grid, newest shared first, 20 at a time with a Load more button under the grid (the first page is server rendered, later pages are added by a client part), and each tile opens the Moment page. A Moment with no photo shows a text tile with its title (or the first 80 characters of its caption (`story`), cut at a word, if it has no title). Each tab has a plain empty line.
- **AC-6**: Tapping the Circle count opens `/profile/circle`, which lists everyone in your Circle (picture, name, @username), ordered by display name. Each row opens that friend's profile. The page has an empty line for zero friends.
- **AC-7**: `/circle` is a search box at the top and, under it, your pending requests (Waiting on you, with Accept and Decline; Waiting on them, with Cancel). There is no Find button, no Your Circle list and no Invite section on this page. The nav badge for requests is unchanged.
- **AC-8**: Search starts at 2 characters and waits 300ms after the last key. It matches usernames that start with what you typed, then usernames that have it anywhere else ("abhi" finds "ragedabhi", changed 2026-11-26), ignores case, and shows at most 8 people (never you). The results change as you type, with no page reload. A screen reader hears a polite status line: "N people found", "No one found with that username.", or the slow down line. Each result shows picture, name, @username and one state: **Add as friend** (not connected), **Request sent** with Cancel, **Accept** (they already asked you), or **In your Circle** (an accepted friend; the whole row opens their profile). Clearing the box clears the results. No match shows "No one found with that username." with a link to `/settings#invite`. Fewer than 2 characters shows nothing.
- **AC-9**: Search is limited to 150 searches per person per window, counted like the exact lookups (through `consumeRate`), separate from the 30 exact lookups. Over the limit, the results area shows a calm "Slow down a little and try again soon." and no results.
- **AC-10**: `/people/[id]` opens only for someone in your Circle. For anyone else (not a friend, a pending request, a former friend, or an unknown id) it is the standard not found page, with the same page for each so it does not reveal who exists. Your own id redirects to `/profile`.
- **AC-11**: A friend's profile shows their picture, name and @username, and two tabs in `?tab=`: **Shared with you** (Moments the friend authored that you are a Companion of, the default) and **Together** (Moments you are both Companions of that the friend did not author). Both are photo grids with the same paging, tiles and empty lines as AC-5. It never shows a Moment you cannot read, and never shows their Circle size.
- **AC-12**: A friend's profile has a quiet actions menu with **Unfriend** (after a confirm dialog, then you land on `/circle`) and, only when they can be helped back in, **Help them back in**. Both work exactly as the old Your Circle row menu did, with the same rules and messages.
- **AC-13**: Settings has an **Invite someone** group with the explanation, the Create link button, the one time link with copy and a success line, and the open links list with Cancel. It works as the Circle version did (one use, 7 days, at most 5 open).
- **AC-14**: The Circle page, New Moment and Settings no longer draw boxes: no card background, no border and no shadow around groups or fields' wrappers. Groups are set apart by spacing and a quiet heading, with at most a thin divider line between rows of a list. Inputs keep a clear underline or fill so they stay findable and meet the 3:1 contrast rule. Focus rings, errors and the sticky Share bar are unchanged in behaviour.
- **AC-15**: Every existing behaviour still works: Echoes, likes, notifications, install, email, password, devices, sign out, theme and ink reveal. Sign out stays in Settings.
- **AC-16**: Keyboard and screen reader: the search is a labelled search field, the result count is announced politely, results are reachable by Tab, and the tabs are links with `aria-current`. Nothing scrolls sideways at 360, 375, 390, 430, 768, 1024, 1280 and 1440 wide.

## Options considered

### Option 1: Prefix search on usernames, a profile area, and a reshaped nav (chosen)

A new search action matching `^query` on the unique username index, new `/profile`, `/profile/circle` and `/people/[id]` pages over new read queries, a new nav, and flat styling.

**Pros**:
- Fits the privacy line (no browsing by name, only by typing the start of a username).
- No new collection; the username index already serves a prefix match.
- One decision settles the open profile question of features 18 and 20.

**Cons**:
- A prefix search lets a person discover usernames by guessing letters. The rate limit and the 8 result cap make mass scraping slow, but a determined member could still do it.
- Unfriend and help back in move, so people used to the Circle list must find them on a friend's profile.

### Option 2: Keep exact username lookup, only restyle

Keep the Find button and exact match, add the profile pages and the new nav.

**Pros**: no new discovery surface at all.

**Cons**: does not meet the request (results as you type, no Find button).

### Option 3: Search by username or display name

**Pros**: easiest to find a real person.

**Cons**: lets members enumerate people by guessing common first names, which weakens the "no list of everyone" rule of spec 0005.

## Decision

**Chosen option**: Option 1: Prefix search on usernames, a profile area, and a reshaped nav.

Build the profile and Circle search as described, with no new collection, one new index (`authorId`, `createdAt`, `_id`) and one new limit.

This replaces: the centre nav list and account menu of spec 0012 (AC-10 to AC-13), the Circle layout and Invite section of feature 19, the exact only lookup form of spec 0005 AC-2 (the exact lookup action stays for the New Moment people picker), and answers the Profile question in features 18 and 20.

## Rationale

The app is a private place for family and close friends (Context), so discovery by display name is not needed and the risk of scraping is the thing to limit. A username prefix with a floor of 2 letters, a cap of 8 and its own rate limit gives live search while keeping the guarantee that you cannot browse everyone. It uses the existing unique index, so it adds no moving part. Putting Unfriend and Help them back in on the friend's profile keeps every existing rule and gives the actions a natural home now the list is a plain list. Keeping lookup and `findUserByUsername` avoids touching New Moment, whose people picker still needs an exact lookup.

The profile pages use plain server rendered pages with `?tab=`, the same approach as the rest of the app, so there is no client state to keep in step. Photo grids use the lead Keepsake the data layer already returns with each Moment, so tiles need no new storage work.

## Feature design

**Data model sketch**: no new collection and no new field. One new index on `Moment`: `{ authorId: 1, createdAt: -1, _id: -1 }` (for Shared by you and Shared with you). Tagged in and Together use the existing `{ companionIds, createdAt, _id }` index. Run `pnpm db:indexes` after the change.

**Profile scopes** (new `src/lib/data/profile.ts`, server only, viewer id first):

| Scope | Filter on `Moment` |
|---|---|
| `mine` | `authorId = viewer` and `companionIds = viewer` |
| `tagged` | `companionIds = viewer` and `authorId != viewer` |
| `friend_shared` (friend F) | `authorId = F` and `companionIds = viewer` |
| `together` (friend F) | `companionIds` contains both viewer and F, and `authorId != F` |

Every scope sorts `createdAt` descending, `_id` descending, with the stable cursor from `cursor.ts`, page size `LIMITS.hearthPageSize`, then goes through `hydrate`. Every scope's filter includes the viewer as a Companion, so a Moment the viewer cannot read can never appear. `friend_shared` and `together` first check `friendStatusWith(viewer, F) === "accepted"`, else throw `NOT_FOUND`.

**Other new data functions**:
- `countCircle(viewerId)`: the number of accepted friends (reuse the friendship query behind `listFriends`).
- `searchPeople(viewerId, query)` in `friends.ts`: normalise the query with `normalizeUsername`, require 2 to `LIMITS.usernameMax` characters of the allowed username characters (else return `[]`), escape it, find `{ username: /^q/ }` (anchored and case sensitive on the stored, already lowercase username, so the unique index serves it) excluding the viewer, limit 8, sort by username, then attach each person's `FriendStatusWith` in one query over the friendship pair keys. Returns `{ id, displayName, username, status }[]`.

**API surface** (search is a GET route handler because it is a read and the client must cancel stale calls; the rest are Server Actions in `src/app/actions`; each calls `verifySession()` first):

| Action | Inputs | Outputs | Auth | Key errors |
|---|---|---|---|---|
| `GET /api/people/search?q=` (`src/app/api/people/search/route.ts`) | `q: string` | `{ people: PersonResult[] }`; 429 with `{ throttled: true }` | session cookie | 401, 429 |
| `loadProfileMomentsAction(scope, personId?, cursor?)` (profile.ts) | scope and optional friend id and cursor, all checked with Zod; a `personId` is rejected on `mine` and `tagged` and required on the friend scopes | `{ moments: TileView[], nextCursor }`, or `{ notFound: true }`, or `{ error }` | session | not found |
| Existing `sendRequestAction`, `cancelRequestAction`, `respondRequestAction`, `unfriendAction`, friend reset | unchanged | unchanged | session | unchanged |

`TileView` is `{ id, title, snippet, leadThumbUrl? }` derived from `MomentView`: the first Keepsake's thumbnail, signed on the server after the scope check (photos stay private, never a raw key), else a text tile. Pictures of people are the existing `Avatar` (coloured initials from id and name); there is no avatar upload.

**Pages** (all call `verifySession()`; `src/proxy.ts` stays the optimistic cookie check):

| Route | Content |
|---|---|
| `/profile` | header, Circle count link, tabs (the Settings gear is the top bar picture on this page) `shared` and `tagged` |
| `/profile/circle` | the friend list |
| `/people/[id]` | friend header, actions menu, tabs `shared` and `together`; `notFound()` if not an accepted friend |
| `/circle` | search and pending requests |
| `/settings` | gains the Invite group |

**Navigation** (`src/components/shell/nav.ts`, `top-bar.tsx`, `app-shell.tsx`, `nav-links.tsx`): `NAV` becomes Hearth, Add, Circle. Notifications and Settings leave the destination list. The top bar is the logo on the left, the centre list (Hearth, Circle), and a right cluster (New Moment button, then theme switch, on 768px and wider, then the bell with badge, then the picture). The tab bar shows Hearth, Add (primary) and Circle. Remove the account menu and the matching `user-menu*` files if nothing else uses them. None of Hearth, Add or Circle is the current page on `/profile`, `/people/[id]` or `/settings`; your picture becomes the Settings gear on `/profile`. The bell keeps `BADGED_HREFS` handling for `/notifications` and `/circle`.

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Profile header | name, @username | `CurrentUser` from `verifySession()` (name and username already carried by the session user) |
| Profile header | Circle count | `countCircle(viewer.id)` |
| Friend header | name, @username | `listFriends(viewer.id)` entry for the id (also proves the friendship), else not found |
| Search | status of each result | `friendStatusWith` rules, derived from the `Friendship` pair row |
| Tabs | active tab | `?tab=` search param, default `shared`, any other value falls back to the default |
| Tiles | lead photo, title, snippet | `hydrate()` keepsakes (first), `title`, first 80 characters of `story` |
| Load more | next page | `nextCursor` from the previous page |
| Friend header | canHelp, for Help them back in | `listFriends(viewer.id)` entry |
| Search limit | window and cap | `THROTTLE.windowMs` and new `THROTTLE.searchesMax = 150`, key `searchKey(userId)` in `throttle.ts` |

**Key invariants**:
- A profile never shows a Moment the viewer is not a Companion of.
- `/people/[id]` returns not found for everything except an accepted friend, with one response for all cases.
- Search never returns the viewer, and never returns more than 8 people.
- The new limit counts every call (nothing is refunded), like the existing lookups.
- Moment authorship, Companions, Echoes and likes are unchanged.

**Security model**: only signed in people can use any page or action here. Read access is the existing rule (Companion). The friend profile exposes only the friend's name, username and Moments both parties may already read. Search exposes a name and username of a member who starts with the typed letters, to any signed in member, which is the one new discovery surface, bounded by AC-8 and AC-9. No change to tokens, passwords or logs; nothing here logs a search query.

**Failure and edge cases**:
- Rapid typing: the client cancels the previous request (`AbortController`) when you type again, so an older slow response never replaces a newer one.
- Search while offline or after an error: show "Could not search. Try again." and keep the typed text.
- A person you tap Add on whose request is already accepted (they accepted at the same time) updates the row to In your Circle; the shared request rules already make a double request one accepted friendship.
- Unfriend from a friend's profile: the page then is not found for you, so the client calls `router.push("/circle")` then `router.refresh()` (the action itself is shared with other callers).
- A friend deletes or loses a Moment while you page: the next page simply omits it.
- A Moment with no photos and no title and no caption cannot exist (existing rules); the text tile would fall back to "A Moment".
- Zero results, zero Moments, zero friends each have a plain empty line.

**Minimal look** (AC-14): keep the existing tokens. Replace `Card` wrappers on Circle, New Moment and Settings with a plain section (heading, then content), use space between groups, and a `border-b border-border` divider only between list rows. Remove the boxed field wrapper on New Moment where it draws a border around groups; keep the soft field style from spec 0014 for inputs themselves.

**Next 16 rules**: `params` and `searchParams` are Promises and are awaited; `notFound()` runs before anything streams. The invite group heading has `id="invite"`.

**Configuration required**: none.

**Critical test scenarios**:
- Search: 2 letters returns username matches, the ones that start with the text first and then the ones that contain it, never the viewer, at most 8 in all, each with the right state, verifies **AC-8**.
- Search over the cap returns the throttled result, verifies **AC-9**.
- A stranger, a pending person and a former friend each get not found at `/people/[id]`; an accepted friend works, verifies **AC-10**.
- `friend_shared` never returns a Moment the viewer is not in; `together` excludes the friend's own Moments; `tagged` excludes your own, verifies **AC-5**, **AC-11**.
- Profile paging gives 20 then the rest with a stable cursor, verifies **AC-5**.
- Unfriend and Help them back in from the friend profile behave as before, verifies **AC-12**.
- Invite create, copy, open list and cancel work from Settings, verifies **AC-13**.
- Nav: three destinations, bell, picture and New Moment button top right, no theme switch in the top bar below 768px, verifies **AC-1** to **AC-3**.

## Build plan

Build approach: Skateboard, so the thinnest whole first, then grow. The order below keeps the app usable after every step.

1. Data: the `Moment` index, `countCircle`, `searchPeople`, `listProfileMoments` with the four scopes and the friend check, plus `THROTTLE.searchesMax` and `searchKey`, with tests on the in memory database and the index test updated, satisfies **AC-5**, **AC-8**, **AC-9**, **AC-10**, **AC-11**
2. Navigation: the new `NAV`, top bar clusters, tab bar and removal of the account menu, with the nav tests updated, satisfies **AC-1**, **AC-2**, **AC-3**
3. Profile: `/profile` with header, count link, gear, tabs, photo grid tile, Load more and the `loadProfileMomentsAction`, satisfies **AC-4**, **AC-5**
4. Circle list and friend profile: `/profile/circle`, `/people/[id]` with tabs, and the actions menu carrying Unfriend and Help them back in, satisfies **AC-6**, **AC-10**, **AC-11**, **AC-12**
5. Circle page: the search box over the `/api/people/search` route (cancelling stale calls), result rows, pending requests, and removal of the old Your Circle list, Find form and Invite section, satisfies **AC-7**, **AC-8**, **AC-9**
6. Settings: move the Invite group in, and link the Circle empty result to it, satisfies **AC-13**
7. Minimal look: flatten Circle, New Moment and Settings, satisfies **AC-14**
8. Tests, accessibility pass, checks at the eight widths and both themes, update the context notes for the Circle and shell areas, satisfies **AC-15**, **AC-16**

## Consequences

**Positive**:
- One clear place for you (your profile) and for each friend, which finally answers the Profile question left open in features 18 and 20.
- Adding a friend is one box, with no separate find step.
- Fewer boxes means a calmer, quicker screen.

**Negative / tradeoffs**:
- Prefix search adds one discovery surface; it is limited but not zero.
- Unfriend and Help them back in are now one level deeper (open the friend, then the menu).
- Putting the theme switch only in Settings on phones adds a step for phone users (the ink reveal is also easier to see from the top bar, which is why laptops keep it).
- A single member can read roughly 115 thousand usernames a day through search (150 searches of 8 results per window). That is accepted for a private family app; there is no daily cap.
- The profile pages add three routes and four read queries to keep fast; the new index covers two of them.

**Neutral**:
- `pnpm db:indexes` must be run once for the new index.
- Specs 0005, 0010, 0012 and features 15, 18, 19, 20 are partly replaced; `/sync` should flag them.
- The old Circle component tests that use the Find form and the Your Circle list will be replaced.

## Follow-up

- [ ] Run `pnpm db:indexes` after the Moment index is added.
- [ ] Remove `AddFriend` (`src/components/circle/add-friend.tsx`) and its tests once the new search is in. Keep `lookupPersonAction` and `findUserByUsername`, which New Moment still uses.
- [ ] Update `src/components/circle/AGENTS.md` and `src/components/ui/AGENTS.md` (Circle screens, nav) after the build, through `/sync`.
- [ ] Features 18 and 20 can now follow: 18 only needs the phone bottom bar checks, 20 only needs the Settings regrouping and a profile photo or edit access, which this spec leaves out on purpose.
