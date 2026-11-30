# Verify: email required at sign up · spec 0017 · updated 2026-11-16
_Steps ticked by owner decision 2026-11-30. They were not run. Untick a step to run it with `/check verify`._
_Steps derived from spec 0017 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Set up once: run `pnpm dev` with `EMAIL_FROM` as the Resend test sender and use your own Resend account address for sign ups (the test sender only delivers to it). A second browser profile helps for the "other account" steps.

## UI / manual
- [x] Open `/sign-up` → the form has Username, Your name, Email, Password; Email is required and is an email field on a phone keyboard → AC-1
- [x] Submit with Email empty, then with `nope` → the message "Enter a valid email address." shows next to Email, and no account is created → AC-1
- [x] Sign up with a good email → a "Check your email" panel shows the address, there is no redirect, and opening `/` still sends you to sign in → AC-2
- [x] Open the mailed link, press Confirm → you land on `/sign-in` with "Email confirmed. Sign in now." and you are not signed in yet → AC-5
- [x] Sign in with the right password → you reach the Hearth → AC-5
- [x] Sign up again with a second username and an address already confirmed on the first account → "That address cannot be used. Try another." under Email, nothing created → AC-3
- [x] Sign up two accounts with the same address, confirm the first, then open the second's link → "That address is already used on another account. Sign in, then choose Use a different address." → AC-3, AC-13
- [x] Sign up but do not confirm; sign in with the right password → "Confirm your email first", the address shown as `a***@domain`, buttons "Send a new link" and "Use a different address", no session → AC-4
- [x] Sign in to the same pending account with a wrong password, and with an unknown username → the usual "That username and password do not match." for both, no pending panel → AC-4
- [x] On the pending panel press "Send a new link" → "If that account is waiting for confirmation, a new link is on its way."; the older link no longer works; a fourth press within 15 minutes shows the same reply but no mail is sent → AC-6
- [x] Sign up with a wrong address (a typo you can read), sign in, choose "Use a different address", enter your real address and the password → a new mail arrives at the real address; the first link is refused as invalid → AC-7
- [x] "Use a different address" with a wrong password → "That username and password do not match."; with an address confirmed on another account → "That address cannot be used. Try another." → AC-7
- [x] Turn off the mail (blank `RESEND_API_KEY`) and sign up → "We could not send the email, try again." appears inside the pending panel (not a plain error), pressing submit again is not needed, and no token row remains → AC-8
- [x] With the Resend test sender, sign up with an address that is not yours → the "no sending domain" note shows in the pending panel → AC-8
- [x] In MongoDB set a pending account's `pendingUntil` to a minute ago, wait about a minute → the account is gone and its username and email can be used again → AC-9
- [x] While an account is pending, search for its username from another signed in account on the Circle page, and request it → not found → AC-9
- [x] Sign up with an invite link, do not confirm → the inviter's Circle is unchanged and no notification arrives; confirm → they become friends and the inviter gets a "friend accepted" notice → AC-10
- [x] Open the invite link again after it was used → "This invite was already used." and sign up still works without it → AC-10
- [x] `/forgot-password` → no sentence about asking a friend; enter the confirmed email → the same reply as for an unknown name → AC-11
- [x] Request a reset for a pending account's username or address → the same reply, and no mail arrives → AC-11
- [x] Open a friend's profile → the menu has only "Remove from Circle", no "Help them back in" → AC-12
- [x] Look at the Hearth, Settings, Circle, sign up and sign in pages → nothing mentions a friend resetting a password or "ask a friend" → AC-12
- [x] Sign in with one of your old test accounts (no email) → it signs in as before, Settings still offers to add an email → AC-14

## Commands
- [x] `pnpm typecheck && pnpm lint` → no errors → AC-1 to AC-15
- [x] `pnpm test` → all tests pass, including `src/lib/data/email-required.test.ts`, `src/app/actions/auth.test.ts`, `src/components/auth/auth-forms.test.tsx` → AC-1 to AC-14
- [x] `pnpm build` → compiles → AC-1 to AC-15
- [x] `pnpm db:indexes` against the real database, then in MongoDB list the `users` indexes → `email_1` is unique with `partialFilterExpression: { emailVerifiedAt: { $type: "date" } }`, and a `pendingUntil_1` index exists with `expireAfterSeconds: 0` → AC-9, AC-13
- [x] Run sign up, resend, change address, forgot password, then search the server output → no email address, token or password appears in any `[auth]` line → AC-15
- [x] `grep -rn "friend_reset\|createFriendReset\|Help them back in" src --include=*.ts --include=*.tsx` → only comments and tests that prove it is gone → AC-12

## Value sourcing checks
- [x] Sign up with `  Sam@Example.COM ` → saved as `sam@example.com` (the `email` input, trimmed and lowercased) → AC-1
- [x] Read `pendingUntil` on a new account → about 7 days after sign up (server clock plus the named constant) → AC-9
- [x] Sign up with an invite → `users.pendingInviterId` equals the inviter's id (the redeemed invite) → AC-10
- [x] The "Check your email" address and the pending panel address come from the typed address and the stored one (masked: first character, `***`, full domain; a one character name still shows `a***@x.com`) → AC-4
- [x] The verify link starts `APP_URL/verify-email/` (never taken from the request host), is stored only as a hash, and expires in 24 hours or at `pendingUntil`, whichever is sooner → AC-5, AC-9
- [x] Resend limits: 3 mails per account and 5 per IP address in 15 minutes (`mail:user:<id>` and `resend:ip:<address>` rows in `loginattempts`), and "Use a different address" counts against the same two → AC-6, AC-7
- [x] Forgot password by email finds only the account where `emailVerifiedAt` is a date, even when a pending account holds the same address → AC-11
- [x] Add an address in Settings that a pending account holds → works for you (only a confirmed address elsewhere blocks it) → AC-3, AC-13
- [x] Settings email change: the old address stays until the new link is confirmed, and confirming it does not redirect to sign in → AC-5

## Acceptance-criteria coverage
- AC-1 sign up form and email checks · AC-2 pending account and Check your email · AC-3 confirmed only address check · AC-4 pending panel and no session · AC-5 Confirm then sign in · AC-6 send a new link · AC-7 use a different address · AC-8 mail failure keeps the pending account · AC-9 7 day clean up and owns nothing · AC-10 invite friendship at confirmation · AC-11 recovery by confirmed email only · AC-12 friend reset gone · AC-13 one confirmed email per account · AC-14 old accounts still work · AC-15 no secrets in logs
