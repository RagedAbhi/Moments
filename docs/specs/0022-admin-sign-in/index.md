# 0022. Admin sign in at /admin

**Date**: 2026-11-26 (updated 2026-11-26: the private address was dropped)
**Status**: In Progress

## Summary

The owner gets an admin area with its own account, kept completely apart from normal accounts. The sign in page is simply `/admin`: anyone who opens it sees a username and password form. The owner signs in with a password, then a code sent by email (the code can be skipped on a device remembered for 30 days), and is signed out after 30 minutes of doing nothing. Every sign in, failure and lock is saved forever. Because the page is open to everyone, the protection is the password, the emailed code, the attempt limits and the record of every try, not a secret address. This feature builds only the sign in and a small home page; the lists and buttons come in features 32 to 35.

## Requirements

**User stories**:
- As the owner, I want a separate admin account that no normal account can turn into, so that a stolen user password never opens the admin area.
- As the owner, I want to open `/admin` and sign in, with no secret address to remember.
- As the owner, I want a password plus an email code, with trusted devices that skip the code, so that it is safe on a new device and quick on mine.
- As the owner, I want every sign in and every failed guess recorded, so that I can see who tried.

**Acceptance criteria**:
- **AC-1**: `/admin` shows the admin sign in form to anyone without a live admin session, whether they are a guest or a signed in normal user. A person with a live admin session sees the admin home page at the same address. The normal sign in session is never read or changed under `/admin`, and `/admin` never sends a person to the normal sign in page. An address under `/admin` that has no page (`/admin/anything`) shows the app's normal not found page with status 404, and a page that exists under `/admin` for admins only (added by features 33 to 35) sends a person without a live admin session to `/admin`.
- **AC-2**: Admin accounts are made only by the terminal command `pnpm admin:create` (one admin; it refuses to make a second). No route, page or Server Action creates, edits, promotes or deletes an admin. Admin accounts live in their own collection; a `User` can never be an admin. The username follows `isValidUsername`; the password is at least 14 characters and at most the existing password maximum.
- **AC-3**: The password step takes a username and password. A wrong username and a wrong password give the same message and the same work: an unknown username runs the password check against a fixed dummy hash (`verifyAgainstDummy`, made once per server), and a test checks that this call happens instead of measuring time. More than 10 wrong tries in 15 minutes for one username, or more than 5 for one network address, lock further tries for those 15 minutes, even with the right password. The limit cannot be beaten by parallel requests: each try writes its attempt row first, then counts, and the row is removed only after a correct password. A holder of a valid device cookie is counted only on that device's own key, so a stranger guessing the username cannot lock the owner out of a remembered device. `pnpm admin:unlock` clears every admin lock, including the daily code count of AC-4.
- **AC-4**: On a device that is not remembered, a correct password sends a 6 digit code by email to the admin's address. The code is valid for 10 minutes and works once. A new code replaces the old one. At most 3 codes can be sent per 15 minutes; a 4th request gets the throttled message, no mail, and a `locked` event. 5 wrong tries on one code kill it, and the wrong try count and the single use are atomic, so parallel submits cannot both pass. Each wrong code also counts against a daily cap of 20 wrong codes per admin (in `DailyAttempt`, key `admin:codewrong:<adminId>`); past the cap, a code step is refused with the throttled message until the next day or `pnpm admin:unlock`. If the mail cannot be sent, the code row is removed, the step cookie is cleared, the rate row is given back, `code_failed` is recorded, no session is made, and the person is told to try again. A step cookie that points at a missing, expired or killed code is ignored and the password form is shown; the next submit clears the cookie.
- **AC-5**: A signed in admin has a database session. It ends after 30 minutes without use, with no other time limit. The session cookie is httpOnly, `Secure` in production, `SameSite=Lax` (so a link from an email or chat still finds the session; nothing in `/admin` changes state on a GET, because every change is a Server Action POST) and limited to the path `/admin`, so the normal app never receives it and a normal session opens nothing in `/admin`. The step and device cookies are `SameSite=Strict`, with the same path. Every cookie clear passes `path: "/admin"`; an expired session cookie is cleared by the next action, because a page cannot write cookies while it renders. When the session has ended, `/admin` shows the sign in form again and pages that need an admin send the person to `/admin`.
- **AC-6**: On the code step, a box "Remember this device for 30 days" is unticked by default. Ticked, it saves a device token for 30 days (fixed, not renewed). On a remembered device, the right password alone signs in. A device token works only for the admin it was made for, only until it expires, and only until the password is changed or the device is forgotten. Forgetting a device also ends every session opened with it.
- **AC-7**: After signing in, `/admin` shows: the admin's name and previous sign in (not the one just made), the 20 newest events (including failed guesses and unknown usernames), the remembered devices each with a Forget button, and a Sign out button. Sign out ends the session row, clears the cookie, goes to `/admin` and refreshes it, so the sign in form shows at once. Nothing else is on the page yet. Display rules: the previous sign in reads "First sign in" when there is none; times are `YYYY-MM-DD HH:mm UTC`; each device row shows the browser string cut to 80 characters, `createdAt` and `expiresAt`; each event row shows the kind as plain words, the detail in brackets when there is one, the time, the network address and the browser string cut to 80 characters, and "unknown name" when no admin is attached.
- **AC-8**: Every attempt and outcome is saved as an `AdminEvent` (the table in Feature design says which steps write which kinds): `password_ok`, `password_wrong`, `locked`, `code_sent`, `code_failed`, `code_wrong`, `code_ok`, `sign_in`, `sign_out`, `idle_end`, `device_trusted`, `device_used`, `device_forgotten`, `admin_created`, `password_changed`, `admin_unlocked`. Each has time, network address, the raw browser string cut to 200 characters, and the admin (none for an unknown username; the text typed is never stored, not in an event and not in a throttle key). `locked` is written once per key per window, not on every refused try. No function in the app edits or deletes an event. Passwords, codes and tokens are never stored in plain form or logged.
- **AC-9**: `pnpm admin:password` changes the password and optionally the email (same rules as AC-2). It ends every session, forgets every remembered device, clears locks, and records `password_changed`. `pnpm admin:unlock` clears the admin locks only and records `admin_unlocked`. There is no web page or email link to change or reset an admin password.
- **AC-10**: `verifyAdmin()` is the one check for admin pages and Server Actions. It returns an actor `{ kind: "admin", id }` (the shape the retention functions of spec 0021 take) or sends the person to `/admin`. Every admin Server Action also refuses a request that did not pass through the proxy's `/admin` rule (a keyed header only the proxy can set), and answers it with the normal not found page. This header is defense in depth: the path limited cookies already stop an action posted elsewhere from reaching `verifyAdmin`. Only `verifyAdmin` builds an `{ kind: "admin" }` actor (a test walks the code and fails on another).
- **AC-11**: Every response under `/admin` carries `Cache-Control: no-store`, `X-Robots-Tag: noindex` and `Referrer-Policy: no-referrer`. Nothing (`robots.txt`, sitemap, links in the app) names `/admin`. Vercel Analytics does not record any address under `/admin`.
- **AC-12**: Normal sign in, sign up, sessions and the proxy rules for normal pages behave as before, and the set of tests that fail today (recorded by name in `verify.md` when it is written) does not grow.

## Decision

**Chosen option**: Option 1, with the private address dropped: a separate admin account, session and sign in, shown at `/admin`.

Admins are their own collection with their own database sessions and cookie. The sign in is password then an emailed code, with a 30 day remembered device that skips the code. The proxy lets `/admin` through for everyone, adds the no store and noindex headers and a keyed header that the admin Server Actions check. The page at `/admin` checks the database and shows either the sign in form or the home page. There is no secret address and no hiding.

**Implementation skills**: none installed for this area. Follows `AGENTS.md` rules (Server Actions in `src/app/actions`, rules and database access in `src/lib/data`, `import "server-only"`, Prettier) and the Next.js 16 proxy guide in `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md`.

## Feature design

**Data model** (five collections, none touch `User`; already built):

| Collection | Fields | Rules |
|---|---|---|
| `Admin` | `_id`, `username` (lowercase), `email`, `passwordHash`, `createdAt`, `lastSignInAt`, `previousSignInAt` | `username` unique. One row for now. Password hashed like user passwords (`password.ts`). |
| `AdminSession` | `_id`, `adminId`, `tokenHash`, `deviceId?`, `createdAt`, `lastSeenAt`, `expireAt`, `ip`, `userAgent` | `tokenHash` unique. `expireAt` = `lastSeenAt` + 30 minutes, and a session is live only while `expireAt` is in the future. A TTL index on `expireAt` removes rows 1 day after it (`expireAfterSeconds` 86400), so `findAdminSession` can still see an expired row and record `idle_end` once before deleting it. |
| `AdminDevice` | `_id`, `adminId`, `tokenHash`, `createdAt`, `lastUsedAt`, `expiresAt`, `userAgent` | `tokenHash` unique. `expiresAt` = `createdAt` + 30 days. TTL index on `expiresAt`. |
| `AdminCode` | `_id`, `adminId`, `challengeHash`, `codeHash`, `createdAt`, `expiresAt`, `wrongTries` | One row per admin (unique `adminId`), replaced on a new code. `expiresAt` = now + 10 minutes. TTL index on `expiresAt`. |
| `AdminEvent` | `_id`, `at`, `kind`, `adminId?`, `ip`, `userAgent` (raw, cut to 200), `detail?` | Never updated or deleted. No TTL. Indexes `{ at: -1 }` and `{ adminId: 1, at: -1 }`. |

Tries are counted in the existing `LoginAttempt` collection with keys prefixed `admin:`, so they never mix with user sign in counts: `admin:user:<HMAC of the normalized username, key SESSION_SECRET>` (never the typed text, and keyed so a typed password cannot be recovered from it), `admin:ip:<ip>`, and `admin:dev:<deviceId>` for a request that carries a valid device cookie (such a request is counted only on this key). Codes sent are counted with `consumeRate` under `admin:code:<adminId>`. Each try reserves its row before the password is checked. A correct password removes only the rows that this try reserved (the user and address rows, or only the device row on a remembered device), so parallel guesses cannot pass the cap. Wrong codes are counted with `consumeDailyRate` under `admin:codewrong:<adminId>`, cap 20.

**Which step writes which event** (all through `recordAdminEvent`; unchanged):

| Step | Events |
|---|---|
| Wrong password or unknown username | `password_wrong` (no `adminId` for an unknown name) |
| A try refused by the lock | `locked`, once per network address and kind in the window (the step checks for an existing `locked` event first) |
| Right password, new device | `password_ok`, `code_sent` |
| Mail cannot be sent | `code_failed` |
| 4th code in 15 minutes | `locked` with detail `code` |
| Wrong code | `code_wrong` (the 5th also kills the code) |
| Right code | `code_ok`, `sign_in`, and `device_trusted` when the box is ticked |
| Right password, remembered device | `password_ok`, `device_used`, `sign_in` |
| Found an expired session row | `idle_end` |
| Sign out, Forget | `sign_out`, `device_forgotten` |
| Commands | `admin_created`, `password_changed`, `admin_unlocked` |

**State transitions** (one sign in attempt; unchanged):
`start` → password wrong → `start` (event, counted). `start` → password right and device remembered → `signed in`. `start` → password right and device not remembered → `code sent` → code right → `signed in` (optionally device remembered). `code sent` → code wrong ×5, or 10 minutes → `start`. `signed in` → 30 minutes idle, Sign out, password change → `start`.

**Surfaces**:

| Surface | Inputs | Output | Auth | Key errors |
|---|---|---|---|---|
| Proxy rule for `/admin` and `/admin/*` (`proxy.ts` plus a pure helper `isAdminPath` in `proxy-rules.ts`, run before the normal rules) | path | the request passes untouched by the normal session rules (no redirect to the normal sign in, no session renewal); the response gets the three admin headers; the forwarded request gets the keyed header `x-moments-admin-gate` (any value sent by the caller is removed first) | none | none |
| Page `/admin` (the only page of this feature) | admin session cookie, step cookie | a live admin session: the home page (AC-7). Otherwise a live code step: the code form. Otherwise the password form | none | none |
| Layout `src/app/admin/layout.tsx` | none | page title and `noindex` metadata only. It does not check the database, so every admin page can stream normally | none | none |
| Server Action `adminPasswordAction` | username, password, ip, user agent, device cookie | signed in, or code step, or a form message | none; refuses a request without the keyed header | INVALID_CREDENTIALS, THROTTLED |
| Server Action `adminCodeAction` | code, "remember" flag, challenge cookie | signed in or a form message | holder of the challenge cookie; keyed header | TOKEN_INVALID, TOKEN_EXPIRED, THROTTLED |
| Server Action `adminSignOutAction` | session cookie | ends the session, clears the cookie, goes to `/admin` and refreshes | `verifyAdmin`; keyed header | none |
| Server Action `adminForgetDeviceAction` | device id | removes that device | `verifyAdmin`; keyed header | NOT_FOUND |
| Data `src/lib/data/admin-auth.ts`: `startAdminSignIn`, `finishAdminSignIn`, `findAdminSession`, `endAdminSession`, `forgetAdminDevice`, `listAdminDevices`, `recentAdminEvents`, `createAdmin`, `changeAdminPassword`, `recordAdminEvent` | per function | per function | per function | `DataError` |
| Cookies (`src/lib/admin-session.ts`) | | `moments_admin` (session, no maxAge, server enforces idle), `moments_admin_step` (challenge, 10 min), `moments_admin_device` (30 days). All httpOnly, secure in production, path `/admin`. `moments_admin` is `SameSite=Lax`; the other two are `Strict` | | |
| Commands `pnpm admin:create`, `pnpm admin:password`, `pnpm admin:unlock` (`scripts/`, read `.env.local`, ask in the terminal, password input hidden) | username, email, password | writes the admin row and an event | machine access | refuses a second admin; refuses a password under 14 characters |

New error codes: none. Reuses `INVALID_CREDENTIALS`, `THROTTLED`, `TOKEN_INVALID`, `TOKEN_EXPIRED`, `NOT_FOUND`. Mail function `sendAdminCodeEmail` in `src/lib/email.ts` with its own small template (already built).

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| password step | the same work for an unknown username | `verifyAgainstDummy(password)` from `password.ts` |
| password step | the username throttle key | HMAC (SHA 256, key `SESSION_SECRET`) of the normalized username cut to 64 characters |
| any event | the network address when the forwarded header is missing | the text `unknown` (all such requests share one key) |
| code step | the code | `crypto.randomInt` 6 digits made at send time; stored as an HMAC (SHA 256, key `SESSION_SECRET`, message `adminId:code`), never in plain form |
| code step | where the mail goes | `Admin.email` |
| code step | the masked address shown on screen | `maskEmail(Admin.email)` from `rules.ts` |
| sessions, devices, codes | expiry times | server clock at the call, plus 30 minutes, 30 days or 10 minutes |
| session touch | idle clock | `lastSeenAt`, moved forward when older than 60 seconds |
| any event | `ip`, `userAgent` | `clientIp(headers)` from `src/lib/ip.ts`; `user-agent` header cut to 200 characters |
| password and code throttles | keys | `admin:user:<hashToken(normalized username)>`, `admin:ip:<ip>` and `admin:dev:<deviceId>`, caps 5 per 15 minutes from `THROTTLE` |
| tokens (session, device, challenge) | the secret | 32 random bytes from `generateToken()`; only `hashToken()` of it is stored |
| home page | name, previous sign in, devices, events | `Admin` row for the verified session (`previousSignInAt`, set to the old `lastSignInAt` at each sign in); `AdminDevice` by `adminId`; the 20 newest `AdminEvent` rows (all of them, because there is one admin and unknown guesses have no `adminId`) |
| home page | times shown | stored `at`, written by the server as UTC with the label UTC |
| step cookie | which code it points at | `challengeHash` equal to `hashToken` of the cookie value |
| `/admin` page | sign in form or home page | `findAdminSession` on the `moments_admin` cookie (a live row), else `findCodeStep` on the step cookie |
| admin Server Actions | "came through the proxy" | the `x-moments-admin-gate` header equals an HMAC (key `SESSION_SECRET`, message the fixed text `admin-gate`) that only the proxy adds; the caller's own value is removed first |
| retention functions | the actor | `verifyAdmin()` returns `{ kind: "admin", id: Admin._id }` |

**Key invariants**:
- No code path makes or promotes an admin except the two terminal commands.
- The admin cookie is only ever sent to `/admin`; the user session cookie is never read in `/admin`.
- A secret (password, code, token) is never saved or logged in plain form. A failed or unknown username is saved as "unknown" with no typed text.
- `AdminEvent` has no update or delete function anywhere in the app (a test walks the data layer and fails on one).
- Throttle rows are reserved before the password is checked; a code's wrong try count and its single use are atomic updates (`findOneAndUpdate` with a `wrongTries` limit, `findOneAndDelete` on `codeHash` and `challengeHash`).
- No throttle key, event or log holds a typed username or password.
- The throttle check runs before the password is verified, so a locked attempt never reveals whether the password was right.
- Wrong guesses for an unknown username are counted the same as for a real one.
- The sign in page gives the same answers to everyone and never says whether a username exists.
- A session touch updates only a row that is still live and older than 60 seconds, so an expired row is never brought back; `idle_end` comes from one atomic delete of the expired row, so two tabs write it once.

**Security model**:
- The page is public, so the strength is in the steps: a long password (14 characters or more), an emailed code on any device that is not remembered, attempt limits, and a record of every try. There is no secret address to leak.
- Access to admin content needs a live `AdminSession` row. The proxy does no admin check; the page or action always calls `findAdminSession` or `verifyAdmin` (same rule as `verifySession`).
- `Referrer-Policy: no-referrer`, `no-store` and `noindex` on every response under `/admin`, and no Analytics event for `/admin` paths. Next.js may set its own `Cache-Control` on dynamic pages, so the headers are tested against a real build and start, not only the proxy helper. A redirect that runs after a page has started streaming is a 200 with a client side redirect, not a 307, so tests must not expect a 307 from a page.
- A request that carries a valid device cookie is counted only on `admin:dev:<id>`, so a stranger cannot keep the owner locked out of a remembered device. On a device without the cookie, a person who knows the username can use up the 10 tries for it and lock the owner out of a new device for 15 minutes; a script from changing addresses can repeat that. The address cap (5) slows one address, the remembered device and the emailed code still protect the account, and `pnpm admin:unlock` clears locks. This is the price of a public page.
- Someone who already has the password could guess codes: 3 codes of 5 tries per 15 minutes is about 1,400 guesses a day. The daily cap of 20 wrong codes per admin brings that to 20 a day.
- Two locks before data: password and, on a new device, a code from the mailbox. The remembered device skips only the code, never the password.
- Compliance scope: the admin can later see personal data of family members. Under India IT Rules 2021 and the DPDP Rules 2025 access to that data should be controlled and logged; this feature records every sign in forever, and feature 32 records every action.

**Configuration required**:
- No new setting. `SESSION_SECRET` already exists (it keys the code hash and the proxy header).
- Mail must already work (`GMAIL_USER` and `GMAIL_APP_PASSWORD`, or Resend with a verified domain). With Resend's shared test sender, the code only reaches the Resend account owner's own address.

**Critical test scenarios**:
- The `/admin` page reads cookies, so it sits inside a Suspense boundary (a build without one fails). A guest and a signed in normal user on `/admin` both get the sign in form with status 200; `/admin/anything` gets a 404; neither is redirected to the normal sign in, verifies **AC-1**.
- A live admin session on `/admin` gets the home page; an expired or forged `moments_admin` cookie gets the sign in form, verifies **AC-1**, **AC-5**.
- Every response under `/admin` carries all three headers; a response outside `/admin` carries none of them; the caller's own `x-moments-admin-gate` header is removed, verifies **AC-10**, **AC-11**.
- Wrong username and wrong password give the same message and both run the password check (the dummy hash for an unknown name); the username key is not the plain hash of the typed text; the sixth try inside 15 minutes is locked even with the right password; 20 parallel wrong guesses let at most 5 reach the password check; a stranger's wrong tries do not lock a valid device cookie; `admin:unlock` clears the lock; no typed username is in `LoginAttempt` or `AdminEvent`, verifies **AC-3**, **AC-8**, **AC-9**.
- New device: password then code signs in; wrong code ×5 kills it; code expires after 10 minutes; second use fails and two parallel right codes make one session; a fourth code in 15 minutes is refused with a `locked` event; the 21st wrong code in a day is refused until the next day or `admin:unlock`; a mail failure removes the code row and step cookie and signs nobody in; a step cookie for a dead code shows the password form, verifies **AC-4**.
- Session ends at 30 minutes idle and not before; sign out ends it, verifies **AC-5**, **AC-7**.
- Remember box: unticked saves nothing; ticked skips the code for 30 days; an expired, forgotten or other admin's device does not; Forget ends its sessions; `admin:password` forgets all, verifies **AC-6**, **AC-9**.
- Every event kind is saved; no unknown username text is stored; no plain secret appears in events or logs, verifies **AC-8**.
- A normal user cookie opens nothing in `/admin`; the admin cookie is not sent to normal pages, verifies **AC-5**.
- `verifyAdmin` returns the actor shape, sends a person without a session to `/admin`, and is the only builder of an admin actor (walk test); the 0021 retention functions accept it; an admin Server Action posted without the proxy's header is refused, verifies **AC-10**.
- The home page shows the previous sign in, not the current one; Analytics drops `/admin` URLs; `robots.txt` has no mention, verifies **AC-7**, **AC-11**.
- The existing proxy tests and the normal sign in tests still pass, verifies **AC-12**.

## Build plan

Approach: Skateboard (the project default). Tasks 1, 2, 4, 5, 6 and 7 were built under the earlier private address plan and stay as they are. Tasks 3 and 8 change.

1. Settings, models and indexes: the five models, `ADMIN` limits and hashed key helpers, `db:indexes` list, satisfies **AC-3**, **AC-8** (built; the `ADMIN_SIGN_IN_PATH` line in `.env.example` and `isValidAdminDoor` are removed in task 3)
2. `createAdmin` and `pnpm admin:create`, satisfies **AC-2** (built)
3. Open the page and drop the door: the proxy's admin rule becomes "pass everything under `/admin` through with the admin headers and the keyed header" (a pure `isAdminPath` helper), removing the door, hidden and content kinds, the rewrite, `HIDDEN_PATH`, the cookie shape check and `ADMIN_SIGN_IN_PATH`; one page at `/admin` that shows the sign in form or the home page; a plain `src/app/admin/layout.tsx` (no `verifyAdmin`, no `instant = false`); delete the `(console)` group and `/admin/sign-in`; `verifyAdmin` redirects to `/admin` instead of a 404; `assertGate` loses its kind; sessions and `findAdminSession` with the idle rule and `idle_end` stay; Analytics `beforeSend` stays, satisfies **AC-1**, **AC-5**, **AC-10**, **AC-11**
4. Password step, code step, `sendAdminCodeEmail`, atomic throttles and code updates, challenge cookie, events by the table, the forms and Server Actions (built; the actions now redirect to `/admin` and check the single keyed header), satisfies **AC-3**, **AC-4**, **AC-5**, **AC-8**, **AC-10**
5. Remembered devices (built), satisfies **AC-3**, **AC-6**
6. The home page content (built; it moves into the `/admin` page), satisfies **AC-7**
7. `changeAdminPassword`, `pnpm admin:password` and `pnpm admin:unlock` (built), satisfies **AC-9**
8. Cross check fixes: the keyed hash for the username key, the caps (10 per username, 5 per address), the daily cap of 20 wrong codes (cleared by `admin:unlock`), `SameSite=Lax` on the session cookie, `path: "/admin"` on every cookie clear, sign out to `/admin` with a refresh, the home page display rules, a Suspense boundary around the page, satisfies **AC-3**, **AC-4**, **AC-5**, **AC-7**
9. Tests: update the door tests to the new rule (`isAdminPath`, the headers, the keyed header, the sign in form for every visitor, a 404 for an unknown admin address, `verifyAdmin` redirects), keep the data layer tests and the walk tests, a note in `src/lib/data/AGENTS.md`, satisfies **AC-1** to **AC-12**

## Consequences

**Positive**:
- Nothing to remember or protect except the password: no private address in Vercel, no bookmark, no 404 trouble.
- Far less code in the proxy and the page, and the forged cookie gap found while building goes away because nothing is hidden.
- Feature 31 still gives features 32 to 35 the single `verifyAdmin()` call and the actor shape that the retention functions already take.

**Negative / tradeoffs**:
- Anyone can find `/admin`, so bots will try it. The protection is the long password, the emailed code, the attempt limits and the record of every try, not secrecy.
- A stranger who knows or guesses the username can use up the 10 tries and lock the owner out of a new device for 15 minutes, and a script can repeat it. A remembered device is not affected, and `pnpm admin:unlock` clears the lock until it is repeated. An alert on `locked` events is a follow up.
- The sign in depends on mail. If the mail provider fails on a new device, the owner cannot sign in until it works, or until a remembered device is used. Recovery is the command on the owner's machine only (`pnpm admin:password`), by design.
- A remembered device is trusted for 30 days; a stolen unlocked laptop with the password known would sign in without a code. Forget and the password command shorten that.
- The remembered device cookie is `SameSite=Strict`. It is only read by the password Server Action, a same address POST, so a link from an email still works. The session cookie is `Lax` for the same reason.
- The per address key trusts the first `x-forwarded-for` entry, which holds on Vercel. The per username and per device keys are the real limits.
- The email code is weaker than an authenticator app (anyone with the mailbox sees it). Accepted by the owner.
- One admin only; roles and more admins need a new decision.

**Neutral**:
- Adds five collections and two terminal commands.
- Admin events are kept with no end date. Feature 32 decides retention of the full audit trail.

## Follow-up

- [ ] Feature 32 (audit trail) should read `AdminEvent` and keep every admin action beside it, with a retention longer than the content.
- [ ] `requireAdmin` in `retention.ts` looks only at `kind`; a test added here keeps `verifyAdmin` the only builder of an admin actor.
- [ ] Features 33 to 35 call `verifyAdmin()` and pass its actor to the spec 0021 functions (`listDeleted`, `getDeleted`, `restoreDeleted`, `extendPurge`, `restoreAccountAsAdmin`).
- [ ] Run `pnpm db:indexes` once against the live database, and remove `ADMIN_SIGN_IN_PATH` from `.env.local` and Vercel if it was set.
- [ ] Confirm mail delivery for the admin address (a sending domain, or Gmail) before relying on a new device sign in.
- [ ] Add a line to `src/lib/data/AGENTS.md` and root `AGENTS.md` about admin sign in (run `/sync` after the build).
- [ ] Consider an authenticator app (TOTP) as a later upgrade of the second step if the mailbox risk matters.
- [ ] If the public page draws many guesses, consider a longer lock or an alert mail on `locked` events (a later decision, not part of this feature).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
