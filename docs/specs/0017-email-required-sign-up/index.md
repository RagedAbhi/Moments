# 0017. Require a confirmed email at sign up and remove friend reset

**Date**: 2026-11-16
**Status**: In Progress

## Summary

Sign up now asks for an email, and the account cannot be used until the person opens the link we mail them and presses Confirm. Because every new account then has a confirmed email, a forgotten password is recovered only by email, and the "friend makes a reset link" help is removed everywhere. An account that is never confirmed is deleted after 7 days. Accounts that exist today are test accounts, so they are left alone and still sign in as before. This changes parts of spec 0003 (sign up and recovery) and spec 0005 (the friend reset button). Mail is sent through a spare Gmail account for now, so no domain is needed to start, and Resend is kept for later: switching is a settings change, not a code change.

## Requirements

**User stories**:
- As a new person, I want to give my email at sign up so that I can always recover my own password.
- As a new person, I want to confirm my email from a link so that I know the address is really mine.
- As a person who mistyped my email, I want to fix it without starting over or waiting a week.
- As a person invited by a friend, I want the same sign up, and to become their friend once I confirm.
- As the owner of a family space, I want no friend to be able to reset another person's password.

**Acceptance criteria** (the contract, each independently checkable):
- **AC-1**: Sign up asks for username, display name, email and password. The email is trimmed and lowercased, at most 254 characters, with a basic format check. A bad email shows a message next to the field and nothing is created. Invite sign up uses the same form.
- **AC-2**: A valid sign up creates a pending account (email saved, not confirmed), sends a verify link, and shows a "Check your email" panel with the address and a link to sign in. It does not sign the person in. The per IP sign up limit of spec 0003 AC-2 still applies.
- **AC-3**: A sign up whose email is already confirmed on another account is refused with the existing "already used" message, which does not say whose. An address that only sits unconfirmed on another pending account does not block it. The same rule applies to "Use a different address" (AC-7) and to adding or changing an email in settings (0003 AC-8, `setEmail`): one shared helper `isEmailConfirmedElsewhere(address, exceptUserId)` checks confirmed addresses only.
- **AC-4**: Signing in with the right password while the email is unconfirmed creates no session. The person sees "Confirm your email first", the address with the middle hidden (like `a***@gmail.com`), a "Send a new link" button and a "Use a different address" option. A wrong password or unknown username gives the same wrong credentials message as before, so this screen never reveals that an account exists. This refusal does not count as a failed sign in.
- **AC-5**: Opening the verify link shows a Confirm button, and opening it never uses it up (spec 0003 AC-8, AC-12). Pressing Confirm within 24 hours saves the email as confirmed and takes the person to sign in with "Email confirmed, sign in now". A used, expired or invalid link shows the reason and a way forward. Changing the email later in settings (0003 AC-8) behaves as before and stays on the settings result page.
- **AC-6**: "Send a new link" always shows the same reply. It sends to the saved address only if the account is pending, at most 3 per 15 minutes per account and 5 per 15 minutes per IP address, and replaces any earlier link.
- **AC-7**: "Use a different address" asks for username, password and the new address. It is refused for a wrong password (counted in the sign in limit), an account that is not pending, a bad address, or one confirmed on another account. Otherwise it replaces the saved address, replaces the link and mails the new address. Every successful call counts against the same mail limits as a resend (3 per 15 minutes per account, 5 per 15 minutes per IP address), so it cannot be looped to mail other people.
- **AC-8**: If the mail cannot be sent at sign up or at a resend, the person sees "We could not send the email, try again" (or the "no sending domain" note while the test sender is in use). The account stays pending and no usable link is left behind. At sign up the screen then shows the same pending panel as AC-4 (username, hidden address, "Send a new link", "Use a different address"), so pressing submit again never gives "username taken". The invite, if any, stays used.
- **AC-9**: A pending account not confirmed within 7 days is deleted automatically, which frees its username and email. A pending account owns nothing: it has no friendships, no Moments, and does not appear in Circle search or any list of people.
- **AC-10**: With an invite, the invite is used up at sign up and marked used by the newcomer (spec 0002 AC-11 rules for refused invites are unchanged), but the friendship with the inviter is created only when the email is confirmed, and the inviter then gets the usual "friend accepted" notice. If the account is deleted unconfirmed, the invite stays used and the inviter makes a new one.
- **AC-11**: Forgot password works only through a confirmed email. The reply wording is the same as today without the "ask a friend" sentence. An email lookup matches confirmed addresses only. Unconfirmed addresses never get a reset mail.
- **AC-12**: Friend reset is gone: no "Help them back in" button, no way to create a friend reset link, no "password reset by a friend" notice, and a friend reset link issued before this release stops working as invalid. No text on any screen, in settings or in Circle mentions asking a friend for a reset.
- **AC-13**: One confirmed email belongs to one account. The unique rule applies to confirmed addresses only.
- **AC-14**: An account with no email (the test accounts from before this release) signs in as before and can still add an email in settings. Nothing is forced on it.
- **AC-15**: No password, token or email address is written to logs. The partly hidden address is shown only after the right password was given, never for an unknown name.

## Decision

**Chosen option**: Option 1: Confirm before first sign in (pending account)

Sign up requires an email and creates a pending account that cannot sign in until the verify link is confirmed, pending accounts are deleted after 7 days, a confirmed email is the only password recovery, and friend reset is removed.

**Email sender (added 2026-11-16)**: Gmail sends the mail for now, through a spare account's App password and `nodemailer`. Resend stays in the code for later. `src/lib/email.ts` picks Gmail when both `GMAIL_USER` and `GMAIL_APP_PASSWORD` are set, and Resend otherwise, so moving to a verified domain means emptying those two variables and setting `EMAIL_FROM`. Gmail always sends as the signed in account, so `EMAIL_FROM` is ignored while Gmail is on. This replaces the "Resend only" email provider call in spec 0003.

**Implementation skills**: `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `resend` (`resend/resend-skills`, `.agents/skills/resend/`) · `react-email` (`resend/react-email`, `.agents/skills/react-email/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model changes** (collections from spec 0002 and 0003):

| Collection | Change | Why |
|---|---|---|
| `users` | new optional `pendingUntil` (Date) | set at sign up to now plus 7 days, removed when the email is confirmed. Present means the account is pending (AC-4, AC-9) |
| `users` | new optional `pendingInviterId` (FK users) | who invited this person, so the friendship is made at confirmation (AC-10) |
| `users` | remove `passwordReset` | friend reset notice is gone (AC-12) |
| `emailTokens` | `purpose` loses `friend_reset`; remove `issuedById` | friend reset is gone (AC-12) |

A user is pending when `pendingUntil` is set. This is the one definition used everywhere (never "has an email and no `emailVerifiedAt`"). `email` is always set for accounts made after this release. Accounts from before this release may have no `email` and no `pendingUntil`.

Indexes:
- `users.email`: unique, but only where `emailVerifiedAt` is a date (partial filter `{ emailVerifiedAt: { $type: "date" } }`, not `$exists`, which would also index a null). This replaces the old index that was unique on every saved email. Every email lookup and the `isEmailConfirmedElsewhere` check include the same `emailVerifiedAt` date condition, so the database can use this index. Run `pnpm db:indexes`; `syncIndexes` drops the old one and builds the new one. The old and new index share the name `email_1`; if the script reports a conflict, drop `email_1` by hand first.
- `users.pendingUntil`: TTL index with `expireAfterSeconds: 0`. Rows without the field are never deleted.

**State transitions**
- Account: none → pending (sign up) → active (Confirm pressed) or deleted (7 days pass). Active accounts never go back to pending.
- Email token `verify`: created → used (deleted on Confirm) or expired. A new request replaces the earlier one.

**Screens and routes**
| Route | Public | Change |
|---|---|---|
| `/sign-up` | yes | adds the email field; on success shows the "Check your email" panel in place (no redirect, no session) |
| `/sign-in` | yes | shows the confirmed banner for `?verified=1`; when the right password meets an unconfirmed email, shows the pending panel with the hidden address, "Send a new link" and "Use a different address" |
| `/verify-email/[token]` | yes | after Confirm for a pending account, sends to `/sign-in?verified=1`; for a settings change keeps the current result page |
| `/forgot-password` | yes | drops the "ask a friend" help text |
| Friend profile menu, Hearth banner | no | "Help them back in" and the reset notice are removed |

Form details follow spec 0003 (labels, `autocomplete="email"` with `type="email"` on the new field, errors tied to fields, a busy state).

**API surface** (Server Actions; the data layer does the work)
| Action | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|
| `signUp` (changed) | username, displayName, email, password, invite? | pending account, verify mail sent, "Check your email" state, no cookie | public, per IP limit | taken username, bad email, email confirmed elsewhere, too many sign ups, invite refused, send failed |
| `signIn` (changed) | username, password, next? | cookie and redirect when active; a "pending" state with the hidden address when the email is unconfirmed | public, throttled | wrong credentials, throttled |
| `resendVerification` (new) | username | same reply always | public, 3 per 15 minutes per account, 5 per 15 minutes per IP | none visible |
| `changePendingEmail` (new) | username, password, address | link sent to the new address | public, uses the sign in limit | wrong credentials, not pending, bad address, email confirmed elsewhere, send failed |
| `verifyEmail` (changed) | raw token | confirmed; for a first confirmation, redirect to sign in with the message | public | expired or used, email taken |
| `requestReset` (changed) | username or email | same reply | public, 5 per 15 minutes per IP | none visible |
| `createFriendReset`, `dismissResetNotice`, `canHelpReset`, `getResetNotice` | removed | | | |

Data layer:
- `createUser` takes the email and makes the pending account (no friendship). It still calls `markInviteUsedBy` at sign up. A send failure does not release the invite.
- `startVerification(userId)` in `account.ts` deletes the person's earlier `verify` tokens, then makes a new one whose `email` is copied from `users.email` (because `verifyEmail` saves the token's address) and whose `expiresAt` is the earlier of clock plus 24 hours and `pendingUntil`. It returns the raw token. Resend and change do not extend `pendingUntil`. When the pending address changes, `users.email` and the token are updated together.
- `verifyLogin` checks the password and the throttle as today, then for a pending account returns a typed result `{ pending: true, username, maskedEmail }` instead of a session. It does not write `lastSeenAt` and does not record a failure. An active account returns `{ id, sessionVersion }` as before.
- `verifyEmail` runs in this order: (1) if the user is pending and has `pendingInviterId`, upsert the friendship with that inviter to `accepted` (idempotent by `pairKey`, and an existing `pending` row becomes accepted); (2) one conditional update on `{ _id, email: row.email }` that sets `email` and `emailVerifiedAt` and unsets `pendingUntil` and `pendingInviterId`, so a stale token cannot confirm an address that was since replaced; (3) notify the inviter. It returns whether this was a first confirmation. A taken address (duplicate key) throws `EMAIL_TAKEN`.
- `changePendingEmail` reuses the same password check and sign in limit as `verifyLogin`, plus the mail limits in AC-7.
- `resendVerification` for an unknown or non pending username still consumes the IP limit and does similar work, so timing does not reveal which usernames exist.
- `findSessionUser` (used by `verifySession`) rejects a user with `pendingUntil` set, as a second guard behind `verifyLogin`.
- `FormState` (`src/lib/form-state.ts`) gains `pending?: { username: string; maskedEmail: string }` for the pending panel (the resend and change forms read the username from it, not from `values`) and `sentTo?: string` for the "Check your email" panel.
- Pending users are excluded in exactly these places in `friends.ts`: `findUserByUsername`, the `User.exists` check in `requestFriend`, and `searchPeople`. Every other read of other people goes through friendships, which a pending account cannot have. A shared filter constant `{ pendingUntil: { $exists: false } }` is used at each.
- Mask rule (one helper): keep the first character of the part before `@`, then `***`, then the full domain (`a***@gmail.com`; a one character name shows `a***@x.com`).
- Wording: a taken address found at first confirmation (the verify page has no session) says "That address is already used on another account. Sign in, then choose Use a different address."

**Value sourcing**
| Action | Value produced / displayed | Source |
|---|---|---|
| `signUp` | the address saved and mailed | the `email` input, trimmed and lowercased (`normalizeEmail`) |
| `signUp` | `pendingUntil` | server clock plus 7 days, a named constant in `rules.ts` |
| `signUp` | `pendingInviterId` | the redeemed invite's `inviterId` (spec 0002) |
| `signUp` | "Check your email" address | the address just typed, in `FormState.sentTo` |
| `signUp` (send failed) | the pending panel | `FormState.pending` with the typed username and the masked address |
| `verifyEmail` (first confirmation) | the inviter notice | the `friend_accepted` notification written by the data layer to `pendingInviterId` |
| `signUp`, `resendVerification`, `changePendingEmail` | the verify link | `APP_URL/verify-email/<token>`, 32 random bytes stored as a SHA 256 hash, `expiresAt` = clock plus 24 hours (0003) |
| `signIn` pending panel | hidden address | `users.email` masked by one helper, shown only after the right password |
| `signIn` pending panel | the username for the resend form | the username the person just typed, in `FormState.pending.username` |
| `resendVerification` | which account and where to mail | exact username lookup, then `users.email`; sent only when `pendingUntil` is set |
| `resendVerification` | per account and per IP limits | `mailUserKey(userId)` (3 per 15 minutes, exists) and a new `resendIpKey(ip)` (5 per 15 minutes), IP from `x-forwarded-for` as in 0003 |
| `changePendingEmail` | which account | username plus password through the same check as `verifyLogin` |
| `changePendingEmail` | mail limits | `mailUserKey(userId)` and `resendIpKey(ip)`, consumed on every success |
| `setEmail` (settings) | "address taken" check | `isEmailConfirmedElsewhere(address, viewerId)`, confirmed addresses only |
| `verifyEmail` | first confirmation or not | the user has `pendingUntil` set before the update |
| `verifyEmail` | the friendship | `users.pendingInviterId` and the user id, pair key from `friendshipPair` |
| `requestReset` | which account for an email | `users` where `email` matches and `emailVerifiedAt` exists |
| `/sign-in` banner | "Email confirmed" text | `verified=1` query value, text from `src/lib/messages.ts` |

**Key invariants**
- A session exists only for an account that is not pending (`pendingUntil` unset), which means an account with a confirmed email or an old account with no email. A pending account never gets a cookie, and `verifySession` rejects one even if a cookie were somehow made.
- `email` and `emailVerifiedAt` change together on confirmation, and the partial unique index on confirmed addresses is the final guard against two accounts confirming the same address.
- A pending account owns nothing. Every lookup of other people (Circle search, friend requests, pickers, mentions) excludes users with `pendingUntil` set, through one shared filter in the data layer.
- The sign in screens never differ in wording or in timing between "no such user" and "wrong password". The pending panel shows only after the right password.
- A password reset mail is sent only to a confirmed address.
- A token is single use and replaced by a newer one of the same purpose (rules of 0003 stay).

**Security model**
- Public: sign up, sign in, forgot password, verify, resend and change pending address. Everything else needs a session, as before.
- A stranger who types someone else's address at sign up can cause one mail to that person, limited to 5 sign ups per IP address per hour. The account stays pending, they cannot confirm it, and the real owner can still use that address. Accepted for a private family app.
- Telling a sign up that an address is already confirmed on another account reveals that the address has an account. Accepted, and the same as the settings email change already does.
- Username squatting: each IP address can make 5 pending sign ups an hour, and each holds its username for up to 7 days. Accepted for a private family app. Email squatting is prevented, because uniqueness applies to confirmed addresses only.
- If the browser already holds another session, `/sign-in?verified=1` redirects to the Hearth and the "Email confirmed" message is lost. Accepted.
- A person who knows a pending username can request a new link (it goes to the saved address, so nothing leaks) but cannot redirect it without the password.
- Removing friend reset removes the whole "a friend can take over an account" risk from spec 0003.
- Data held: email addresses are personal data, as 0003 already notes. No compliance regime applies.

**Configuration required**:
- `GMAIL_USER`: the spare Gmail address that sends the mail. Used only together with `GMAIL_APP_PASSWORD`.
- `GMAIL_APP_PASSWORD`: a 16 letter Google App password (needs 2 step verification on that account). A secret: never committed, set in `.env.local` and in Vercel.
- `APP_URL`, `RESEND_API_KEY` and `EMAIL_FROM` keep the meaning from spec 0003. `RESEND_API_KEY` and `EMAIL_FROM` matter only while the two Gmail variables are empty.
- Later, to use Resend: verify a sending domain, set `EMAIL_FROM` to an address on it, and empty the two Gmail variables.

**Critical test scenarios** (each maps to an acceptance criterion in ## Requirements):
- Happy path: sign up, see "Check your email", open the link, press Confirm, land on sign in with the message, sign in, verifies **AC-1**, **AC-2**, **AC-5**
- Happy path: sign up with an invite, confirm, the inviter and newcomer are friends only after confirmation, verifies **AC-10**
- Failure case: right password before confirming creates no session and shows the pending panel; wrong password shows the normal wrong credentials message, verifies **AC-4**
- Failure case: a typo email, use a different address with the password, the new link works, the old one does not, verifies **AC-7**
- Failure case: the mail sender (Gmail or Resend) returns an error at sign up, the person sees the retry message, the account is pending and no usable token remains, and a resend then works, verifies **AC-8**, **AC-6**
- Failure case: after 7 days (TTL fired) the pending account is gone and the username and email are free to reuse, verifies **AC-9**
- Failure case: two pending accounts with one address, the first confirms, the second gets "already used" and fixes its address, verifies **AC-3**, **AC-13**
- Failure case: forgot password for a pending account's address sends nothing and gives the same reply, verifies **AC-11**
- Auth/permission: an old friend reset link is refused as invalid, and the button, banner and wording are gone from screens, verifies **AC-12**
- Permission: pending users do not appear in Circle search or friend requests, and a pending address does not block `setEmail` for its real owner, verifies **AC-3**, **AC-9**
- Failure case: a sign up whose mail fails shows the pending panel, and submitting again does not say "username taken", verifies **AC-8**
- Failure case: "Use a different address" called in a loop stops mailing after 3 in 15 minutes, verifies **AC-7**
- Failure case: first confirmation with an invite where the friendship insert already exists still ends confirmed, with an accepted friendship, verifies **AC-10**
- Compatibility: an old account with no email signs in and can add an email in settings, verifies **AC-14**
- Logging: a captured log of sign up, resend and reset contains no address, token or password, verifies **AC-15**

## Build plan

Approach: **Skateboard** (project default). The thinnest usable whole first: a new person can sign up with an email, confirm and sign in. Then the fix and resend paths, then recovery wording, then the removal of friend reset, and last the clean up of docs and tests. Tasks 1 to 4 can be built and tried today with Gmail sending to any address.

1. [x] Data and rules: add `pendingUntil` and `pendingInviterId` to `users`, swap the email index to confirmed only, add the `pendingUntil` TTL index, remove `passwordReset`, add the 7 day constant, `resendIpKey` and its cap, and run `pnpm db:indexes`, satisfies **AC-9**, **AC-13**
2. [x] Data layer: `createUser` with email and pending fields (no friendship), `startVerification`, `verifyEmail` returning first confirmation and creating the invite friendship, `verifyLogin` returning the pending result, the "exclude pending" filter in the three `friends.ts` places, `findSessionUser` rejecting pending users, `isEmailConfirmedElsewhere` used by sign up, change pending address and `setEmail`, and the `FormState` fields, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-9**, **AC-10**
3. [x] Sign up: email field on the form, `signUp` action sends the mail and returns the "Check your email" state, masked address helper and new messages, satisfies **AC-1**, **AC-2**, **AC-8**, **AC-10**
4. [x] Sign in and confirm: pending panel on sign in, `?verified=1` banner, `/verify-email` redirect on first confirmation, satisfies **AC-4**, **AC-5**
5. [x] Fix and resend: `resendVerification` and `changePendingEmail` actions with their panel forms, satisfies **AC-6**, **AC-7**, **AC-8**
6. [x] Recovery: `requestReset` matches confirmed addresses only, change the forgot password and sign up copy, satisfies **AC-11**
7. [x] Remove friend reset: delete the data functions, actions, `ResetNotice` and its use on the Hearth, the "Help them back in" menu and its form, the `friend_reset` token purpose and `issuedById`, `friendResetKey`, `friendResetsMax`, `friendResetTokenMs`, the unused messages, and the Hearth text that asks people to add an email, satisfies **AC-12**
8. [x] Old accounts and tests: confirm an account with no email still signs in and can add an email, update or delete tests that used friend reset, add Vitest for every scenario above, satisfies **AC-14**, **AC-15** and the scenarios for **AC-1** to **AC-13**
9. [x] Docs: add an "Amended by 0017" note to specs 0003, 0005 and 0016 where they describe friend reset or optional email (done 2026-11-16). The `src/lib/data/AGENTS.md` line is left to `/sync`, satisfies **AC-12**
10. [x] Email sender: `src/lib/email.ts` sends through Gmail (`nodemailer`) when `GMAIL_USER` and `GMAIL_APP_PASSWORD` are set, else through Resend, with `.env.example` and tests for the switch, and no address, body or password in any log, satisfies **AC-2**, **AC-8**, **AC-15**

## Migration plan

**Strategy**: no data migration and one index change. Mail goes through Gmail now, with a switch to Resend later.
**Phases**:
1. Build and test locally with Gmail (`GMAIL_USER` and `GMAIL_APP_PASSWORD` in `.env.local`).
2. Delete the old test accounts. After that no account lacks an email.
3. Run `pnpm db:indexes` against production, add the Gmail variables and `APP_URL` in Vercel, then release. Sign up from a second address to prove a non owner receives the mail.
4. Later, when a domain exists: verify it in Resend, set `EMAIL_FROM` to an address on it, empty the two Gmail variables, redeploy, and sign up again from another address to prove it. No code change.
**Rollback**: first run `updateMany({}, { $unset: { pendingUntil: 1 } })` on `users`, or drop the `pendingUntil` index, because that TTL index stays in the database after a code revert and would keep deleting accounts that now hold Moments and friends. Then revert the release. Pending accounts made meanwhile can then sign in with an unconfirmed email, which is acceptable. Index revert: rebuilding the old unique index fails if two accounts hold the same unconfirmed address, so delete one first.
**Risks**: if Gmail stops sending (a wrong App password, or Google limiting the account), no new person can finish sign up until it is fixed or Resend is turned on. The old and new `email` index share a key, so check that `db:indexes` replaced it. A pending account swept after 7 days leaves its invite used.

## Consequences

**Positive**:
- Every new account has a confirmed address, so password recovery is one clear path.
- No friend can take over another person's account.
- Less code to keep: the friend reset action, notice, token type, throttle and button all go.
- Reuses the existing `verify` token, Confirm page and mail limit. Sending works today through Gmail with no domain, and can move to Resend by settings alone.

**Negative / tradeoffs**:
- Sign up now needs a mail round trip. A lost or slow mail, or a spam folder, stops someone getting in.
- Gmail is a stopgap. Mail comes from a personal address, may land in spam more often, is limited to about 500 a day, and the account could be locked if Google sees it as abuse. Use a spare account only.
- The App password is a secret that now lives in env variables, so it must stay out of git and be set in Vercel.
- Two senders to keep working (Gmail and Resend), with a small amount of extra code in `src/lib/email.ts`.
- People who forget their password and never confirmed (or have no email, like old test accounts) have no recovery at all.
- A typo needs the "Use a different address" step, which is one more screen and one more action to maintain.
- A pending account swept after 7 days wastes the invite it came from.
- Everyone behind one IP address shares the 5 per hour sign up limit and the resend limit.

**Neutral**:
- Old accounts without an email keep a small legacy branch in sign in until they are deleted.
- Account deletion and data export are still not designed (carried from spec 0002).
- Spec 0003 remains the record of the session, sign in throttle and email link rules, with the parts above amended.

## Follow-up

- [ ] Before inviting family: set `GMAIL_USER`, `GMAIL_APP_PASSWORD` and `APP_URL` in Vercel, redeploy, and prove a second address receives the mail. Watch the first mails for the spam folder.
- [ ] Later, buy a domain, verify it in Resend, set `EMAIL_FROM`, and empty the two Gmail variables (see Migration plan, phase 4).
- [ ] Delete the old test accounts, then remove the "account with no email may sign in" branch and the settings "add an email" nudge, and tick AC-14 as retired.
- [x] Add an "Amended by 0017" note to specs 0003, 0005 and 0016 (done 2026-11-16). The old text stays as history.
- [ ] `src/lib/data/AGENTS.md` mentions `friendResetKey`; update it when that code is removed (a `/sync` step).
- [ ] Skills `nextjs-app-router-patterns` and `resend` are not yet in root `AGENTS.md` under `## Agent skills` (carried from 0003); add them if you want them loaded by default.
- [ ] Confirm that `pnpm db:indexes` replaces the `email` index (same key, new options) before the first deploy.
- [ ] Decide account deletion for people who want out, before inviting people outside the family.
