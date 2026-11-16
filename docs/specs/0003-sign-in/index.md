# 0003. Sign up, sign in and recovery with sealed cookie sessions and Resend email

**Date**: 2026-11-06
**Status**: Accepted

> **Amended by [0017](../0017-email-required-sign-up/index.md) on 2026-11-16.** Email is now required at sign up and must be confirmed before the first sign in, so these parts no longer hold: **AC-1** (sign up makes a pending account and signs nobody in until the email is confirmed), **AC-9** and its "ask a friend" help text (a password is recovered only by confirmed email), **AC-10** and **AC-11** (friend reset and its notice are removed, with `createFriendReset`, `dismissResetNotice`, the `friend_reset` token purpose, `emailTokens.issuedById` and `users.passwordReset`), **AC-13** (an invite's friendship is made when the email is confirmed), and the settled calls "After sign up", "Newcomers without friends or email", "No domain yet" and the Resend only email sender (Gmail sends for now and Resend is kept for later, chosen by env variables; see 0017). The old text below stays as history.

## Summary

Anyone can create a Moments account with a username, a display name and a password, and stays signed in on their device for a long time. The session is a sealed cookie (a cookie only the server can read or change) that holds the person's id and a version number, and every request checks that version against the database, so changing a password signs out other devices straight away. If someone forgets their password they can use a verified email, or, if they never added one, ask an accepted friend for a reset link. This replaces the shared Circle Key entry from spec 0001 and builds the screens on the account data from spec 0002.

## Requirements

**User stories**:
- As a new person, I want to sign up with a username, name and password so that I have my own account in under a minute.
- As a returning person, I want to stay signed in on my phone and laptop so that I do not type my password each time.
- As a person who forgot my password, I want a way back in whether or not I added an email.
- As a friend, I want to help someone locked out by giving them a reset link.
- As a person, I want to add an email, change my password, and sign out other devices from settings.
- As a person whose password was reset by a friend, I want to be told who did it and when.

Account data rules (username format, password hashing, the sign in throttle, session version, email tokens) are fixed in spec 0002 (its AC-1, AC-13, AC-14, AC-15). The criteria below cover what this spec adds: the screens, the session and the recovery flows.

**Acceptance criteria** (the contract, each independently checkable):
- **AC-1**: Sign up with a valid username (0002 AC-1), a display name of 1 to 40 characters and a password of 8 to 128 characters creates the account, signs the person in on this device, and lands them on the Hearth. A taken username (any casing) or a bad field shows a message next to that field, and nothing is created.
- **AC-2**: Sign up is open but limited: a sixth sign up from one IP address within one hour is refused with a clear "too many sign ups, try later" message. The counting rows delete themselves after an hour.
- **AC-3**: Sign in with a username (any casing) and password lands on the Hearth, or on the page the person was trying to reach when that is a path inside this site. A wrong username and a wrong password give the same message, so the form does not reveal which usernames exist. The check takes a similar time either way.
- **AC-4**: A signed in person stays signed in after closing and reopening the browser or installed app, for up to 400 days from their last visit. Signing out ends the session on this device. A signed out visitor opening any page except the public auth pages is sent to sign in. A signed in person opening sign in or sign up is sent to the Hearth.
- **AC-5**: After 5 failed sign ins in 15 minutes from one IP address or against one username (0002 AC-13), the next attempt is refused with a message saying to try again in about 15 minutes, and the right password is also refused during that time.
- **AC-6**: After a password change, a reset, or "sign out other devices", a cookie held by any other device stops working on its next request and that device is sent to sign in. The device that made the change stays signed in (except after a reset, where every device including the current one must sign in again).
- **AC-7**: Change password in settings needs the current password and a new one of 8 to 128 characters. A wrong current password changes nothing.
- **AC-8**: Adding or changing an email in settings needs the current password, then sends a verification link to the new address (a new request replaces any earlier pending one). The link opens a page with a "Confirm" button, because mail scanners open links and must not use them up. The address is saved on the account, and marked verified, only when the person presses Confirm within 24 hours. Until then the old email state is unchanged. An address already used by another account is refused with a message that does not say whose.
- **AC-9**: Forgot password takes a username or an email. The reply on screen is always the same wording. If the account has a verified email, a reset link (valid 1 hour, single use) is sent to it. The page also tells people without an email to ask a friend for a reset link. Opening the link lets the person choose a new password, which signs out every device, then sends them to sign in with a "password changed" message.
- **AC-10**: An accepted friend can create a reset link for a friend whose account has no verified email. The link is shown once with a copy button, is valid for 1 hour, is single use, and a new link replaces any earlier friend link for that person. It is refused if the person has a verified email or is not an accepted friend, with the same wording for both, and the friend only ever sees a yes or no "can help" flag, never the email state. A friend can create at most 5 such links in 15 minutes. Using it works like AC-9. The friend must pass the link to the owner and must not open it themselves; the screen that shows the link says so. Every friend reset is logged with both user ids.
- **AC-11**: After a friend reset, the account owner sees a notice on their next sign in, "Your password was reset by <name> on <date>", which stays until they dismiss it. An email reset shows no notice.
- **AC-12**: A verify or reset link that is used, expired, or not valid shows a clear reason and a way forward (request a new one). A link works once, even if opened twice at the same moment. Choosing a bad new password does not use up the link.
- **AC-13**: Opening an invite link and signing up creates the account and the friendship (0002 AC-11). A used, cancelled or expired invite shows the reason, and the person can still sign up without it.
- **AC-14**: "Sign out other devices" in settings bumps the session version and keeps the current device signed in.
- **AC-15**: No password, token or full email body is written to logs. Sending an email that fails shows "We could not send the email, try again" and does not break sign up, and the link row is not left usable.
- **AC-16**: The auth pages, the web manifest and all icons open without a session, so the iPhone home screen install gets its name and icon. The session cookie works in the installed app.

## Decision

**Chosen option**: Option 1: Own sign up and sign in screens on a sealed cookie session (`iron-session`) with Resend for email

Build accounts on the data in spec 0002 with Server Actions for every form, a sealed `httpOnly` cookie holding `userId` and `sessionVersion`, a server side check on every request, open sign up limited per IP address, and a recovery ladder of verified email first, then a friend issued reset link.

**Implementation skills**: `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `resend` (`resend/resend-skills`, `.agents/skills/resend/`) · `react-email` (`resend/react-email`, `.agents/skills/react-email/`)

Next.js 16 note for the build: `middleware.ts` is now `proxy.ts` (see `node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md`), and the docs' authentication guide recommends a data access layer for real checks. Read both before writing code, as `AGENTS.md` requires.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**: spec 0002 holds `users`, `friendships`, `emailTokens`, `loginAttempts`. This spec changes four things, all confirmed:

| Collection | Change | Why |
|---|---|---|
| `emailTokens` | `purpose` gains `friend_reset` | a reset a friend issued |
| `emailTokens` | new `issuedById` (FK users), set only for `friend_reset` | to show who reset the password (AC-11) |
| `emailTokens` | new `email` (string), set only for `verify` | the new address is saved on the user only after the link is opened (AC-8) |
| `users` | new optional `passwordReset` `{byId, at}` | the notice in AC-11. Set by a friend reset, cleared when dismissed |
| `signupAttempts` (new) | `ip` string, `at` Date, TTL index 3600 seconds | counts sign ups per IP address (AC-2) |

Indexes added: `signupAttempts {ip, at}` plus the TTL on `at`; `emailTokens {userId, purpose}` (replace an earlier friend link, find a user's pending verify token). Spec 0002's `emailTokens` TTL on `expiresAt` already cleans old rows.

**Session cookie** (sealed with `iron-session` and `SESSION_SECRET`): `{userId, sv, iat}`. `sv` is the user's `sessionVersion` when the cookie was made, `iat` is the issue time. Name `moments_session`, `httpOnly`, `secure` in production, `sameSite=lax`, `path=/`, `maxAge` 400 days.

**State transitions**
- Token (`verify`, `reset`, `friend_reset`): created → used, or expired. Used is a delete of the row, so it cannot repeat. A new `friend_reset` for the same person deletes the earlier one first.
- Session: none → signed in (cookie issued) → signed out (cookie removed) or invalidated (`sv` no longer matches).

**Screens and routes** (all in `src/app`, forms are Server Actions, no separate API routes)
| Route | Public | Shows |
|---|---|---|
| `/sign-in` | yes | username, password, link to sign up and forgot password. Optional `next` path |
| `/sign-up` | yes | username, display name, password. Optional invite token in `?invite=` |
| `/forgot-password` | yes | username or email field, the always same reply, the "ask a friend" help text |
| `/reset/[token]` | yes | new password form for both email and friend links, or the reason it cannot be used |
| `/verify-email/[token]` | yes | result of opening the verify link (needs no sign in, so it works from a mail app) |
| `/settings` | no | change password, email (add, change, verify state), sign out other devices, sign out |
| Hearth banner | no | the AC-11 notice, with a dismiss button |

Form details every screen follows: labels on every field, `autocomplete="username"`, `current-password` and `new-password` so password managers and iPhone Keychain fill in, `autocapitalize="none"` and `autocorrect="off"` on username, errors tied to their field, a visible busy state while the Server Action runs, and the submit button disabled while busy. Friend reset has no screen of its own here: the Friends feature (scope 10) puts a "Help them back in" button on a friend's row, which calls `createFriendReset` below.

**API surface** (Server Actions unless noted; 0002's domain functions do the data work, these wrap them with the session and the screens)
| Action | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|
| `signUp` | username, displayName, password, invite? | sets cookie, redirect to Hearth | public, per IP limit | username taken, bad field, too many sign ups, invite refused with reason |
| `signIn` | username, password, next? | sets cookie, redirect to `next` or Hearth | public, throttled | same wrong credentials message, throttled |
| `signOut` | none | clears cookie, redirect to sign in | signed in | none |
| `changePassword` (0002) | current, new | new cookie for this device | signed in | wrong current, bad new |
| `signOutOthers` | none | `sessionVersion` + 1, new cookie for this device | signed in | none |
| `requestEmail` (0002 `setEmail`) | address, currentPassword | verify mail sent | signed in, 3 sends per 15 minutes | wrong password, address unusable, send failed |
| `verifyEmail` (0002) | raw token (from the route), posted by the Confirm button | address saved and `emailVerifiedAt` set | public | expired or used |
| `requestReset` (0002) | username or email | same reply always | public, 5 per 15 minutes per IP | none visible |
| `resetPassword` (0002) | raw token, new password | `sessionVersion` + 1, redirect to sign in | public | expired or used, bad password |
| `createFriendReset` (new) | friend user id | raw token shown once, link | signed in, accepted friend, 5 per 15 minutes | not a friend, target has verified email |
| `dismissResetNotice` (new) | none | `passwordReset` removed | signed in | none |
| `verifySession` (new, server only, not an action) | cookie | current user or redirect to sign in | n/a | cookie missing, bad seal, `sv` mismatch |

`verifySession` is the data access layer from the Next.js guide: every Server Component, Server Action and route handler that needs a person calls it first (wrapped in React `cache` so it runs once per request). It reads the cookie, then does one indexed lookup of the user by id and compares `sv` with `sessionVersion`.

**Value sourcing**
| Action | Value produced / displayed | Source |
|---|---|---|
| Every protected request | who is asking | the unsealed cookie `userId`, then the `users` row, rejected if `sv` differs from `sessionVersion` |
| `signUp` | the caller's IP address | first entry of `x-forwarded-for` (spec 0001) |
| `signUp` | `sessionVersion` start | 0, set by 0002 `createUser` |
| `signIn` | the page to land on | the `next` input, used only if it starts with `/` and not `//`, else the Hearth |
| `signIn` | the cookie `sv` and `iat` | `users.sessionVersion` and the server clock |
| `signIn` | wrong credentials timing | when the username is unknown, hash the given password against a fixed dummy argon2 string so both paths cost the same |
| Proxy refresh | when to renew the cookie | `iat` older than 7 days: reseal with the same `userId` and `sv` and a new `iat` and `maxAge` |
| Email send | the link base | `APP_URL` env var, never taken from the request |
| `requestEmail` | the address the token stores | the `address` input, lowercased and trimmed, in `emailTokens.email` |
| `verifyEmail` | which user to update | `emailTokens.userId` of the matching hash |
| `requestReset` | which user | exact username lookup, or the verified `users.email` match |
| `requestReset` | email sent or not | sent only when `emailVerifiedAt` is set; the screen reply never depends on it |
| `createFriendReset` | token, hash, expiry | 32 random bytes (base64url), stored as SHA 256 hash, `expiresAt` = server clock + 1 hour |
| `createFriendReset` | allowed? | an accepted `friendships` row between the viewer and the target, and `users.emailVerifiedAt` unset |
| `resetPassword` | who is reset | `emailTokens.userId` of the matching hash |
| `resetPassword` (friend link) | `passwordReset.byId`, `.at` | `emailTokens.issuedById` and the server clock |
| Hearth banner | friend's display name | lookup of `users.displayName` by `passwordReset.byId` at read time |
| Hearth banner | date text | `passwordReset.at`, shown in the viewer's browser locale and time zone |
| Settings | email status | `users.email`, `emailVerifiedAt`; a pending change is shown as "waiting for you to open the link" from a live `verify` token |

**Key invariants**
- A cookie is accepted only when the seal is valid AND its `sv` equals the user's current `sessionVersion`. The proxy checks only that a cookie exists and unseals (a quick redirect for strangers); `verifySession` does the real check. The proxy is never the only guard (the Next.js guide says so).
- Every action that changes the password bumps `sessionVersion`. Only `changePassword` and `signOutOthers` reissue a cookie for the current device. Reset does not.
- A token is single use: redeem with one conditional delete (`findOneAndDelete` on `tokenHash` where `expiresAt` is in the future). The new password is validated before the delete, so a bad password does not burn the link.
- A `friend_reset` token exists only for a person with no verified email, and at most one per person.
- `users.email` and `emailVerifiedAt` change together, only when a `verify` token is redeemed, and the redeem re-checks the address is still unique (the unique index is the final guard).
- The sign in screens never differ in wording or in timing between "no such user" and "wrong password".
- `next` is never an absolute URL.

**Security model**
- Public: `/sign-in`, `/sign-up`, `/forgot-password`, `/reset/*`, `/verify-email/*`, the manifest and icons. Everything else needs a valid session.
- Password hashing and throttle rules are 0002's. Passwords and raw tokens are never stored or logged; tokens are stored as hashes.
- Server Actions check the request origin themselves (a Next.js default), which covers cross site form posts; `sameSite=lax` is a second layer.
- Friend reset is a deliberate trust grant: any accepted friend of someone with no verified email can take the account. Accepted for a private family app, softened by the 1 hour life, the 5 per 15 minute limit, and the AC-11 notice. Adding a verified email removes this path for that account.
- Open sign up means strangers can create accounts. They can see nothing until someone accepts their friend request, and friends are found by exact username only (0002).
- Data collected: username, display name, optional email (personal data), IP address held in short lived attempt rows. No compliance regime applies for a private family app. Account deletion is still undesigned (see Follow-up).

**Settled calls** (made by the architect, not asked):
- **Session library:** `iron-session` as chosen in 0001, current stable version checked at install. Runner up: `jose` with hand written cookie handling.
- **Where the cookie is set:** in Server Actions only (Next.js cannot set cookies while rendering a page). The renewal every 7 days is done in `proxy.ts` on the response, which can set cookies.
- **Cookie lifetime:** 400 days (the longest browsers accept), renewed when `iat` is over 7 days old, so a regular user never signs in again.
- **After sign up:** signed in at once, with no email verification step, then the Hearth with its empty state (which points to adding friends).
- **After a reset:** go to sign in with a "password changed" message, not signed in automatically. Runner up: sign in automatically, rejected because a reset link in the wrong hands would then also sign in straight away.
- **Email link lifetimes:** verify 24 hours, email reset 1 hour, friend reset 1 hour.
- **Email send limits:** verify mail 3 per 15 minutes per user; reset requests 5 per 15 minutes per IP. Stored as `loginAttempts` rows written on every request, with keys `mail:user:<id>`, `reset:ip:<address>` and `friendreset:<issuerId>`. (0002 writes sign in rows on failure only; these keys are counted on every request because each request costs a mail.)
- **Sign up limit:** 5 per IP address per hour, counted in `signupAttempts` (written on success only, so typos do not burn the limit). Runner up: a bot check.
- **Where `next` travels:** the proxy redirects a stranger to `/sign-in?next=<path and query>`; the sign in page copies it into a hidden form field. The guard accepts only a value starting with one `/`, and rejects `//`, `/\`, control characters, and the auth pages themselves (no redirect loops).
- **Hearth target:** until 0002's Hearth task exists, the page at `/` is a stub owned by build task 5 of this spec that shows the signed in person's display name and the AC-11 banner.
- **Messages:** one `src/lib/messages.ts` table holds every user facing auth string and the three link reason codes `used`, `expired`, `invalid`, so wording is decided once.
- **Input rules:** usernames and emails are trimmed and lowercased before any lookup. The forgot password field is an email if it contains `@`, else a username. Email: at most 254 characters and a basic format check. Display name: trimmed, 1 to 40 code points, no control characters.
- **Link pages:** `/reset/*` and `/verify-email/*` send `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. The link format is `APP_URL/reset/<token>` and `APP_URL/verify-email/<token>`. Opening a link (GET) never uses it up; only the submit does.
- **Sign up count:** refused when 5 rows already exist for the IP address in the last hour. The attempt row is written before the account is created and deleted if creation fails, so parallel requests cannot slip past the limit. A refused invite does not count.
- **Pending tokens:** a new `verify` request deletes the person's earlier `verify` token, like `friend_reset`. Only the latest `passwordReset` is kept on a user.
- **Throttle keys:** these supersede the throttle line in 0002 (sign up, reset and invite redemption use the keys named in this spec).
- **Locking someone out:** the per username sign in limit means anyone can block a username for 15 minutes with wrong guesses. Accepted for a private family app.
- **Newcomers without friends or email:** they have no recovery path. The sign up page says so in one line, and the empty Hearth suggests adding an email.
- **No domain yet:** while `EMAIL_FROM` is the test sender, a send to anyone but the account owner fails. The app logs a clear "no sending domain" line and the settings email section shows a short note, instead of a vague error.
- **Dummy hash:** one fixed argon2id string generated at build, used so an unknown username costs the same time as a wrong password.
- **Email provider:** Resend, through its official Node SDK, sending server side only. Mail is plain, short, and built with React Email so it renders in mail apps. Each mail has a text version.
- **Email sender until a domain exists:** `EMAIL_FROM` is Resend's shared test sender, which delivers only to the Resend account owner's own address. So the email paths are built and testable, but only friend reset works for other people until a domain is verified in Resend and `EMAIL_FROM` is changed. No code change is needed then.
- **Caching:** pages that read the session are dynamic. Never cache a response that contains user data.
- **Logging:** log auth events by type only (sign up, sign in failed, throttled, reset requested, friend reset created) with the user id when known and no passwords, tokens or addresses.

**Configuration required**:
- `SESSION_SECRET`: at least 32 random characters (already in 0001)
- `APP_URL`: the public site address used in email links, such as `https://moments.example.com`
- `RESEND_API_KEY`: from the Resend account (prerequisite: create the account, no domain needed to start)
- `EMAIL_FROM`: the sender address. Starts as Resend's test sender. Becomes something like `Moments <hello@yourdomain>` after a domain is verified
- Removed from 0001 (also noted in 0002): `CIRCLE_KEY`, `CIRCLE_KEY_VERSION`

**Critical test scenarios** (each maps to an acceptance criterion in ## Requirements):
- Happy path: sign up, land on the Hearth, close the browser, reopen still signed in, sign out, sign in again, verifies **AC-1**, **AC-3**, **AC-4**
- Happy path: add an email, open the verify link, then reset a password by email, verifies **AC-8**, **AC-9**
- Happy path: friend creates a link for a locked out friend with no email, they reset, they see the notice on next sign in and dismiss it, verifies **AC-10**, **AC-11**
- Failure case: sixth sign up from one IP address in an hour is refused, and works again after the rows expire, verifies **AC-2**
- Failure case: sixth failed sign in is refused even with the right password, verifies **AC-5**
- Failure case: unknown username and wrong password give the same text, and similar timing, verifies **AC-3**
- Failure case: change password on laptop, the phone's next request goes to sign in, the laptop stays in, verifies **AC-6**, **AC-7**
- Failure case: a reset link opened twice at once works once; an expired one gives the reason; a bad new password keeps the link alive, verifies **AC-12**
- Failure case: Resend returns an error, the person sees the retry message and no usable token is left, verifies **AC-15**
- Failure case: `next=https://evil.example` lands on the Hearth, verifies **AC-3**
- Auth/permission: a friend tries a friend reset for someone with a verified email, and a non friend tries any friend reset, both refused, verifies **AC-10**
- Auth/permission: a signed out visitor opening the Hearth is sent to sign in, and the manifest and icons still load, verifies **AC-4**, **AC-16**
- Invite: sign up through a valid invite makes the friendship; an expired invite shows why and sign up still works, verifies **AC-13**

## Build plan

Approach: **Skateboard** (project default). The thinnest usable whole first: sign up, sign in, the session and sign out, so every other feature has a person to work with. Settings and recovery come next, then email, last the paths that need friends and invites. Tasks 1 to 6 need only 0002 tasks 1 to 4 (connection, rules, users, throttle). Tasks 7 and 10 wait on 0002 tasks 7 and 10 (friendships, invites). The Resend account and key are needed before task 8.

1. Session module `src/lib/session.ts`: `iron-session` config, `createSession`, `destroySession`, and `verifySession` (cookie, user lookup, `sv` check, wrapped in `cache`), satisfies **AC-3**, **AC-4**, **AC-6**
2. `src/proxy.ts`: optimistic redirect for signed out visitors, redirect signed in people away from sign in and sign up, the 7 day cookie renewal, and a matcher that leaves auth pages, `/_next`, the manifest and all icons alone, satisfies **AC-4**, **AC-16**
3. `signupAttempts` model with its TTL index, the sign up page and `signUp` action (with the form details above), satisfies **AC-1**, **AC-2**
4. Sign in page and `signIn` action with the safe `next` path, the dummy hash path, and the throttle messages, satisfies **AC-3**, **AC-5**
5. `signOut`, the settings page shell, and the empty Hearth redirect target check, satisfies **AC-4**
6. Change password and `signOutOthers` in settings, satisfies **AC-6**, **AC-7**, **AC-14**
7. `passwordReset` field, `emailTokens` additions, `createFriendReset`, the reset notice banner and `dismissResetNotice`, satisfies **AC-10**, **AC-11**
8. `src/lib/email.ts` (Resend client, failure handling) and the React Email templates for verify and reset; `requestEmail`, the `/verify-email/[token]` route and the settings email section, satisfies **AC-8**, **AC-15**
9. `/forgot-password`, `requestReset`, and `/reset/[token]` with `resetPassword`, shared by email and friend links, with the single use delete and the used or expired reasons, satisfies **AC-9**, **AC-12**
10. Invite aware sign up (`?invite=`), with the refused reasons and the "sign up without it" path, satisfies **AC-13**
11. Vitest for the session check, token redeem, `next` path guard, throttles and `createFriendReset` rules, satisfies **AC-2** to **AC-7**, **AC-10**, **AC-12**, **AC-13**

## Consequences

**Positive**:
- A real account per person, so Moments, friends and notifications all hang off a stable id.
- One database lookup per request keeps "sign out everywhere" instant and honest.
- Recovery works for people with no email, with no extra service, through people who already trust them.
- Only Resend is new. Everything else reuses the 0001 stack and 0002 data.

**Negative / tradeoffs**:
- Hand built auth screens are more code and more to get right than a library. The 0002 data model (own `users`, own `sessionVersion`) made a library a poor fit; the cost is the tests in task 11.
- A friend can take over an account that has no verified email. This is accepted and reduced, not removed.
- Open sign up invites fake accounts. The per IP limit only slows them. A determined person with many IP addresses can still make accounts, though they reach nothing until befriended.
- With no domain, nobody except the Resend account owner can receive mail, so email verification and email reset cannot work for family members yet. Friend reset is the only working recovery until a domain is added.
- Every request pays one database read for `verifySession`. Fine at this size.
- The shared IP limits punish a household behind one router (sign ups and failed sign ins count together). Accepted in 0001.
- On iPhone the installed app has its own cookie jar, so someone who signed in in Safari signs in once more after install (from 0001).
- This spec replaces these parts of 0001: the Circle Key entry, `CIRCLE_KEY` and `CIRCLE_KEY_VERSION`, the `keyVersion` check in middleware, and the Circle Key rate limit. Everything else in 0001 stands.

**Neutral**:
- Email addresses become personal data the app holds.
- Passwords may be reset by email, by a friend, or changed in settings. Three paths to test.
- Phone push and social sign in are out of scope. Passkeys could be added later as another way to sign in.

## Follow-up

- [ ] Update spec 0002's throttle line and AC-15 wording to defer to the keys and reset behaviour in this spec (a cross check found they differ).
- [ ] Mark spec 0001's auth rows as replaced (a one line note was added to 0001 by this run). Confirm the wording when you review.
- [ ] Verify the current `iron-session` version and its Next.js 16 usage (cookies API is async in current Next.js) at install time.
- [ ] Create the Resend account and API key before task 8. Add and verify a sending domain when you have one, then change `EMAIL_FROM`. Until then email verification and email reset reach only the account owner.
- [ ] `resend` and `react-email` skills were installed. They belong in root `AGENTS.md` under `## Agent skills`, or in a nested `src/lib/AGENTS.md` for email, via `/audit` or `/sync`. The Resend MCP server was declined.
- [ ] Friends feature (scope 10): add the "Help them back in" button that calls `createFriendReset`.
- [ ] Account deletion and data export are still not designed (carried from 0002). Decide before inviting people outside the family.
- [ ] Consider an extra safeguard for friend reset if the group grows, such as asking a second friend to confirm.
- [ ] `/architect friends & invites` should keep the invite link flow consistent with task 10 here.
- [ ] Skills not yet in `AGENTS.md`: `vercel-react-best-practices` and `nextjs-app-router-patterns` (carried from 0002).
