# 0005. Friends and invites screens

**Date**: 2026-11-09
**Status**: Accepted

> **Amended by [0017](../0017-email-required-sign-up/index.md) on 2026-11-16.** Friend reset is removed, so the story about helping a locked out friend, **AC-9** (the "Help them back in" button and the yes or no flag) and the `createFriendResetAction` row of the API surface no longer apply. An invite's friendship is now made when the new person confirms their email, not when they sign up. The old text below stays as history.

## Summary

This spec adds one new page, Circle, where you see your friends, answer friend requests, find someone by exact username, and invite someone who is not in the app yet with a one time link. The rules behind all of this already exist in the data layer (specs 0002 and 0003), so the work is mostly screens, Server Actions (the forms' server side functions), and a few small data additions. Two limits keep it safe: 30 username lookups and 10 new requests per 15 minutes, and at most 5 open invite links at a time. Pin a Moment and Echoes both need this page to exist first, because Companions are picked from friends.

## Requirements

**User stories**:
- As a person in the app, I want to find a relative by their exact username and send a friend request so that we can share Moments.
- As a person who got a request, I want to accept or decline it, and see how many are waiting without opening the page.
- As a person, I want to invite someone who has no account with one link, see my open links, and cancel one I no longer want to work.
- As a person who opens an invite link while already signed in, I want to be told what happens, not be thrown to the home page.
- As a friend of someone locked out with no email, I want the "Help them back in" button on their row (spec 0003 AC-10).

**Acceptance criteria** (the contract, each independently checkable):
- **AC-1**: A Circle page at `/circle` is reachable from the nav (top bar and phone tab bar) once built. It shows, top to bottom: Friend requests (only when there are any), Your Circle, Add a friend, Invite someone. An empty Circle shows an empty state that points to Add a friend and Invite someone.
- **AC-2**: Add a friend takes an exact username (spec 0002 rules, case insensitive). On a match it shows the person's display name and one of: Send request, "Request sent", "Already in your Circle", "They asked you, Accept". On your own username it says "That is you". On no match, or an invalid username, it says the same "No one has that username" for both. A person may do at most 30 lookups per 15 minutes; past that it says to try again later.
- **AC-3**: Sending a request creates a pending friendship and tells the other person (existing notification). If the other person already asked you, sending makes you friends at once and says so. A person may send at most 10 new requests per 15 minutes. Incoming requests show Accept and Decline. Outgoing requests show Cancel. Declining tells nobody. Accepted people appear in Your Circle.
- **AC-4**: The Circle item in the nav shows a count badge of incoming requests, hidden at 0 and shown as `9+` above 9. The badge is part of the link's accessible name (for example "Circle, 3 requests waiting"). It is replaced by the Notifications inbox later (feature 11), not removed from this spec's behavior until then.
- **AC-5**: Unfriend asks first in a dialog: "Remove <name> from your Circle? Moments you shared stay as they are." Confirming removes the friendship for both people. It does not change any Moment or Echo. Cancelling closes the dialog and changes nothing.
- **AC-6**: Invite someone creates a link `<APP_URL>/sign-up?invite=<token>`. The link is shown once, with a Copy button and a Share button (the phone share sheet where the browser offers it, hidden otherwise). The link works once, for 7 days. A person with 5 open invites is refused with a clear message to cancel one first.
- **AC-7**: Open invites are listed with the date made and the date it expires, each with Cancel. Used, cancelled and expired invites are not listed. The list never shows a token or link. Cancelling makes that link refuse with "This invite was cancelled."
- **AC-8**: Opening an invite link behaves by who opens it. A new person: sign up creates the account and the friendship (spec 0003 AC-13, unchanged). Used, cancelled, expired or invalid: the reason shows and sign up still works (unchanged). Signed in: the sign up form is not shown; the page says "<name> invited you" with the right next step: Send request, "You are already friends", "Request already sent", "<name> already asked you, Accept", or "This is your own invite link". The link is not used up.
- **AC-9**: A friend's row shows "Help them back in" only when that friend has no verified email. The page only ever learns a yes or no flag, never the email state or address (spec 0003 AC-10).
- **AC-10**: Every mutation checks the session on the server and takes the viewer from it, never from the form. No screen lists people who are not already in your Circle or in a request with you; the only way to see another person is one exact username lookup.
- **AC-11**: The page works and reads well at 360, 768 and 1280 wide, with touch targets of at least 44 pixels, a dialog that traps and returns focus, and success and failure messages announced to screen readers. It uses the kit from spec 0004 (Card, Avatar, Button, Dialog, Banner, Toast, EmptyState, Field).

## Decision

**Chosen option**: Option 1: One Circle page with its own actions, on the existing data layer.

Build a `/circle` page in the signed in app shell with five client islands (lookup, request rows, unfriend dialog, create invite, invite rows) and Server Actions in `src/app/actions/circle.ts`. Add six small functions and one index to the data layer rather than new collections.

Read `node_modules/next/dist/docs/` for the Server Action, `revalidatePath` and proxy details before writing code, as `AGENTS.md` requires.

## Rationale

Reasoning and options: see [rationale.md](./rationale.md).

## Feature design

**Data model sketch**: no new collections. `friendships` and `invites` keep their shape (spec 0002). Additions:

| Change | File | Notes |
|---|---|---|
| `listOpenInvites(viewerId)` returns `{id, createdAt, expiresAt}[]`, newest first, for invites with no `usedAt`, no `cancelledAt`, and `expiresAt` in the future | `invites.ts` | Never returns a token or hash |
| `createInvite` throws `INVITE_LIMIT` when the viewer already has 5 open invites | `invites.ts`, `errors.ts` | Count uses the same open filter. A race between two parallel creates may allow a sixth; accepted (see Consequences) |
| `countIncomingRequests(viewerId)` | `friends.ts` | pending rows with the viewer in `userIds` and `requesterId` not the viewer |
| `friendStatusWith(viewerId, otherId)` returns `none` · `sent` · `received` · `accepted` | `friends.ts` | One `pairKey` read. Drives the lookup result and the invite landing panel |
| `listFriends(viewerId)` extended to return `{id, displayName, canHelp}[]`, still sorted by name | `friends.ts` | `canHelp` is true when the friend's `emailVerifiedAt` is unset (a friend with an email entered but not verified also shows Help, per spec 0003 AC-10). The email itself is never returned. Existing callers ignore the new field |
| `openInviteFilter(inviterId, now)` shared by `createInvite` (the cap) and `listOpenInvites` | `invites.ts` | One definition, so the cap and the list cannot drift |
| `lookupKey(userId)` = `lookup:<id>`, `requestKey(userId)` = `friendreq:<id>` | `throttle.ts` | Used with `consumeRate` (30 and 10 per 15 minutes) |
| Index `invites {inviterId: 1, expiresAt: -1}` | `models/invite.ts` | Run `pnpm db:indexes`. The index test must still pass |
| Message strings for the new codes and screens | `messages.ts` | One place, Moments words |

**State transitions**: unchanged from spec 0002. Friendship: none → pending → accepted, or pending → deleted (decline or cancel), accepted → deleted (unfriend). Invite: open → used · cancelled · expired.

**API surface** (Server Actions in `src/app/actions/circle.ts`; a page `/circle`; no HTTP routes):

| Action | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|
| `lookupPersonAction` | `username` (req) | `{person: {id, displayName}, status}` or a message | signed in, 30 per 15 min | not found (one wording), throttled |
| `sendRequestAction` | `personId` (req) | `pending` or `accepted` | signed in, 10 per 15 min | not found, already friends, throttled |
| `respondRequestAction` | `personId` (req), `accept` (bool) | `accepted` or `declined` | signed in | no such request (stale page) |
| `cancelRequestAction` | `personId` (req) | done | signed in | not found (stale page) |
| `unfriendAction` | `personId` (req) | done | signed in | not found (stale page) |
| `createInviteAction` | none | `{link, expiresAt}` shown once | signed in | `INVITE_LIMIT` |
| `cancelInviteAction` | `inviteId` (req) | done | signed in, own invites only | not found |
| `createFriendResetAction` | `friendId` | existing, spec 0003 | signed in | existing |

Every action returns the project's `FormState` shape (or a small typed extension for the lookup result) and calls `revalidatePath` for `/circle` and for the layout that draws the nav badge. A stale page error shows "That has already changed. Refreshing." and reloads the lists.

`/sign-up` changes: the proxy lets a signed in person through when the URL has an `invite` parameter (today it redirects every signed in person from `/sign-up`). The page calls `getCurrentUser()`; when signed in it renders the invite landing panel (AC-8) instead of the form.

**Behavior details** (settled so the build does not guess):
- **Limits.** `lookupPersonAction` and `sendRequestAction` call `consumeRate` first, before any other work, and refund nothing, so invalid usernames and "already friends" still count. The limit message is one fixed string in `messages.ts` with no wait time (`consumeRate` returns none).
- **Lookup card.** Its controls follow `friendStatusWith`: Send request (`sendRequestAction`), "Request sent" with Cancel (`cancelRequestAction`), "They asked you" with Accept (`respondRequestAction`), "Already in your Circle". After any of these the card refreshes from the action result. "That is you" is decided on the server in `lookupPersonAction`. `sendRequestAction` trusts only the session for who is asking; a posted person id is only a target, covered by the 10 per 15 minute limit and one not found wording.
- **Action mapping.** `cancelRequestAction` calls `unfriend`; decline calls `respondFriend(accept=false)`; accept calls `respondFriend(accept=true)`.
- **Stale pages.** `NO_SUCH_REQUEST` or `NOT_FOUND` from respond, cancel, unfriend or cancel invite shows "That has already changed. Refreshing." and the client calls `router.refresh()`.
- **Refresh and badge.** The `(app)` layout reads the incoming count. Every mutation calls `revalidatePath("/", "layout")`.
- **Invite link panel.** The new link lives in client state only; never in the URL, a cookie or server props, so a refresh loses it by design. The panel can be dismissed. Making a second link replaces the one on screen. The Share button is not rendered on the server and appears after load when `navigator.share` exists (no layout shift), sharing title "Join me on Moments" and the link as the text. Dates in the panel and the list both use the `local-date` component (browser time zone).
- **Invite landing, signed in.** A bad link (used, cancelled, expired, invalid) shows the same reason text as for a new person, with no buttons. Send request and Accept reuse `sendRequestAction` and `respondRequestAction` with the inviter id, stay on the panel and show the new status. The proxy lets a signed in request through only when `invite` is non empty; nothing else on `/sign-up` or `/sign-in` changes. A stale cookie with an invite link falls through to the normal sign up form (add a test).
- **Lists.** Your Circle sorts by name. Friend requests are two sub lists, "Waiting on you" then "Waiting on them", each newest first.
- **Accessibility.** Success and failure messages go in a live region tied to the form state. After a dialog removes a row, focus moves to the list heading.
- **Logging.** Reuse the `logAuth` style in `auth.ts` (type, user ids, no tokens, links or typed usernames). Do not add a logger.

**Value sourcing**:

| Action or screen | Value produced or displayed | Source |
|---|---|---|
| Lookup result | person's display name and id | `findUserByUsername` (exact, normalized username from the input) |
| Lookup result | "That is you" | compare the looked up id with the session user id |
| Lookup result, invite landing | status (none, sent, received, accepted) | `friendStatusWith(sessionUserId, personId)` |
| Send request | who is asking | session user id, never the form |
| Nav badge | request count | `countIncomingRequests(sessionUserId)`, read in the `(app)` layout and passed to the nav as a `badges` prop |
| Your Circle rows | name, `canHelp` | `listFriends(sessionUserId)` (extended) |
| Friend requests rows | names, direction | `listRequests(sessionUserId)` (existing) |
| Create invite | link | `APP_URL` + `/sign-up?invite=` + the raw token from `createInvite`, built like `resetLink` in `auth.ts` |
| Create invite | expiry text | `expiresAt` from `createInvite` (server clock + 7 days, `LIFETIME.inviteMs`) |
| Open invites rows | made and expires dates | `listOpenInvites(sessionUserId)`, shown in the viewer's browser time zone with the existing `local-date` component |
| Invite landing | inviter name and id | `checkInvite(token)` (existing) |
| Invite landing | "your own link" | inviter id equals session user id |
| Throttle keys | lookup and request counters | `lookup:<sessionUserId>`, `friendreq:<sessionUserId>` in `loginAttempts` |
| Unfriend dialog | the other person's name | the row being acted on |

**Key invariants**:
- Two people never have more than one friendship row (existing pair key); a friendship exists as accepted only after the asked person accepts, except the crossing request case (existing).
- A person has at most 5 open invites, apart from the parallel create race.
- An invite token is shown once and never stored in plain form; no list or log shows it.
- Opening an invite while signed in never marks it used.
- The page never receives or renders another person's email state.

**Security model**: all actions call `verifySession()` first and read the viewer only from it. Another person's id comes from the form but is only ever used as the target of a rule the data layer checks (accept needs a pending request from that person; unfriend needs a friendship or your own pending request; cancel invite needs you as inviter). Lookup is exact username only, rate limited, with one wording for not found and invalid so it does not confirm which names are near misses. No compliance scope beyond the existing private family app; names are the only personal data on this page. Log by type only (request sent, accepted, declined, unfriended, invite created, invite cancelled) with user ids and never tokens, links or usernames typed into the lookup.

**Configuration required**: none new. `APP_URL` (already in `.env.example`) must be the public address, because invite links are built from it. Run `pnpm db:indexes` after the index change.

**Critical test scenarios** (each maps to an acceptance criterion):
- Happy path: A looks up B, sends a request, B accepts, both see each other in Your Circle, verifies **AC-2**, **AC-3**
- Happy path: A creates an invite, a new person signs up through it, both are friends, the invite leaves the open list, verifies **AC-6**, **AC-7**, **AC-8**
- Failure case: crossing requests end as one accepted friendship; a sixth open invite is refused; the 31st lookup and 11th request in 15 minutes are refused, verifies **AC-2**, **AC-3**, **AC-6**
- Failure case: cancelled, used and expired links show their reason; a signed in person opening a link leaves it unused, verifies **AC-7**, **AC-8**
- Auth/permission: a person cannot cancel another's invite, accept a request not sent to them, or see `canHelp` as anything but a flag; actions without a session are refused, verifies **AC-9**, **AC-10**
- UI: component tests for the lookup result states, the unfriend dialog, the invite link panel (Copy, Share hidden when unsupported), the badge text; a check at 360, 768 and 1280, verifies **AC-1**, **AC-4**, **AC-5**, **AC-11**

## Build plan

Approach: **Skateboard** (project default). The thinnest usable whole first (see your Circle and send and answer requests), then invites, then the edge landing and the extras.

1. Data additions in `src/lib/data`: `listOpenInvites`, the 5 invite cap and `INVITE_LIMIT`, `countIncomingRequests`, `friendStatusWith`, the `canHelp` field on `listFriends`, the shared open invite filter, the two throttle keys, the `invites` index, and tests in the style of `moments.test.ts`, satisfies **AC-6**, **AC-7**, **AC-9**, **AC-10**
2. Turn on the Circle nav item, read incoming count in the `(app)` layout, pass a `badges` prop through `AppShell` to `NavLinks`, and draw the badge, satisfies **AC-1**, **AC-4**
3. `/circle` page with Your Circle (rows with Avatar, empty state) and Friend requests (Accept, Decline, Cancel) plus the actions `respondRequestAction` and `cancelRequestAction`, satisfies **AC-1**, **AC-3**
4. Add a friend: `lookupPersonAction`, `sendRequestAction`, the two limits, the result states, satisfies **AC-2**, **AC-3**
5. Unfriend dialog and `unfriendAction`, satisfies **AC-5**
6. Invite someone: `createInviteAction`, `cancelInviteAction`, the link panel with Copy and Share (extract the one time link panel from `HelpThemBackIn` so both use it), the open invites list, satisfies **AC-6**, **AC-7**
7. Signed in invite landing: proxy lets `/sign-up?invite=` through, `/sign-up` page branch and panel, satisfies **AC-8**
8. Drop `HelpThemBackIn` onto friend rows where `canHelp`, satisfies **AC-9**
9. Messages, logging by type, empty and error states, styleguide check at 360, 768 and 1280, run `pnpm db:indexes`, `pnpm test`, `pnpm typecheck`, `pnpm lint`, satisfies **AC-10**, **AC-11**

## Consequences

**Positive**:
- Pin a Moment and Echoes can pick Companions and mentions from a real Circle.
- No new collections, services or secrets. The existing rules and tests carry most of the safety.
- Invite links cannot leak from the database, because they are never stored.

**Negative / tradeoffs**:
- A lost invite link cannot be shown again; the person cancels it and makes a new one.
- The 5 invite cap is checked then written, so two parallel creates can reach 6. Harmless for a family app; a hard cap would need a counter document.
- The nav badge costs one indexed read on each signed in page load, until Notifications replaces it.
- Unfriending keeps a former Companion's access to shared Moments (open item in the scope's Deferred list). The dialog says Moments stay, but not who can still see them.
- A declined person can ask again, up to 10 times per 15 minutes, and declining tells nobody. There is no block feature. Accepted for a private family app.
- The limits are per account, not per IP address. Sign up needs an invite or a friend, so a patient stranger is slowed, not stopped.
- Lookup by exact username lets anyone who guesses a name learn that it exists. The 30 per 15 minute limit slows guessing but does not stop a patient one.

**Neutral**:
- The friend request alert is temporary; feature 11 owns the inbox.
- `HelpThemBackIn` and invite link share one extracted panel component.

## Follow-up

- [ ] Decide the unfriending rules for former Companions (scope Deferred list) before inviting anyone outside the family.
- [ ] Consider a block or "stop asking" option if repeated requests after a decline ever become a problem.
- [ ] When Notifications (feature 11) ships, retire the badge or feed it from the inbox count.
- [ ] A verified Resend domain would allow emailing an invite later. Not needed now.
