# 0017 rationale: Require a confirmed email at sign up and remove friend reset

## Context

> ⚠️ Premise note: "Confirm your email before first sign in" only works if mail can reach every person. Today `EMAIL_FROM` is Resend's shared test sender (spec 0003), which delivers only to the Resend account owner's own address. Shipped as is, nobody else could finish sign up, and with friend reset removed there would be no way back for anyone. Build it now, but treat a verified sending domain as a release gate (see Migration plan).

Spec 0003 made email optional. Accounts were usable from the first minute, and a person who never added an email relied on an accepted friend to make a one time reset link. That path is a deliberate trust grant: any friend can take over an account with no verified email. It also needs screens, a notice banner, a throttle and a token type that exist only for it.

The data layer already has most of what email needs: `users.email` and `emailVerifiedAt`, a `verify` token with a 24 hour life, a Confirm button page that mail scanners cannot use up, a per account mail limit, and Resend sending with a clear "no sending domain" error. What is missing is making the email a required part of sign up, holding the account until it is confirmed, and cleaning up accounts that never confirm.

Two forces shape the design. First, an email typed at sign up is not proof the person owns it, and a typo means recovery would go to the wrong place, so the address must be confirmed before the account counts. Second, a typed but unconfirmed address must not block the real owner of that address from signing up later, so uniqueness has to apply to confirmed addresses only.

Workspace: single app, Next.js 16 App Router, Mongoose, Resend, iron-session. Affects the data layer (`src/lib/data`), the auth actions, the auth screens and the Circle screens.

## Options considered

### Option 1: Confirm before first sign in (pending account)

The account is created at sign up but cannot sign in until the email is confirmed. Unconfirmed accounts are deleted after 7 days.

**Pros**:
- Every account that can sign in has a confirmed address, so "recovery is only by email" is true.
- A typo cannot create a working account whose recovery goes to a stranger.
- Matches the existing Confirm button flow and token code.

**Cons**:
- Sign up takes a mail round trip, and a slow or lost mail blocks the person.
- Needs a pending state, a clean up, and screens to resend and to fix a typo.
- Depends on mail reaching everyone (a domain must be verified first).

### Option 2: Sign in at once, confirm later

Sign up saves the email unconfirmed and signs the person in. A banner nudges them to confirm. Reset works only once confirmed.

**Pros**:
- Fastest sign up, no pending state, no clean up.

**Cons**:
- A person who never confirms has no recovery, which brings back the problem friend reset solved.
- A typo goes unnoticed until the day it matters.

### Option 3: Trust the typed email, never confirm

**Pros**:
- Simplest build.

**Cons**:
- Resets could go to a mistyped or someone else's address, which is a takeover risk.
- Cannot be told apart from a real address.

## Rationale

Reasoning and options are in the sections above and below.

The family recovery story needs a working address, and only a confirmed address proves that. Option 2 leaves a gap for anyone who skips the banner, which is the exact case friend reset covered, so removing friend reset would be unsafe with it. Option 3 gives no proof at all. Option 1 reuses what exists (the `verify` token, the Confirm page, the mail limit, the Resend error handling) and adds only a pending state and a clean up. The cost is a mail round trip at sign up, which is acceptable for a small private family app once mail can actually reach them, and that is why working mail is a release gate (met by Gmail for now, see the update at the end).

Calls made without asking:
- **Confirm does not sign you in.** Pick: send to sign in with a message. The link proves the mailbox, not the password, and it is often opened on another device. Runner up: sign in automatically, rejected because it opens a session on whichever browser clicked the link.
- **Pending accounts hold nothing.** The friendship from an invite is created at confirmation, not at sign up, so a swept account leaves no stray friend. Runner up: create it at sign up and hide pending people, rejected because every list would need the filter and one miss would show a ghost.
- **Typo recovery needs the password.** "Use a different address" asks for username and password so a stranger cannot redirect someone else's pending account. Runner up: let a new sign up with the same username replace a pending one, rejected because it lets anyone take a name from a person who is mid sign up.
- **Resend needs no password.** It always shows the same reply and sends only to the saved address, so it leaks nothing and cannot redirect mail. It is limited per account and per IP address.
- **Clean up by a TTL index on a `pendingUntil` date** (the database deletes the row by itself), not a scheduled job. The app has no job runner and the project already uses TTL indexes. The field is removed when the email is confirmed, so confirmed accounts are never touched.

## Update 2026-11-16: email sender, Gmail now and Resend later

**Context.** Resend only sends from a domain you own and have verified, and the shared test sender delivers only to the Resend account owner. With a confirmed email now required to sign in, that blocks everyone except you until a domain exists. You chose not to buy a domain yet.

**Options considered**
- **Option A: Resend with a bought domain.** Best long term: trusted sender, good deliverability, one service. Cons: costs a few dollars a year, and needs DNS setup before anyone else can sign up.
- **Option B: Gmail now, with Resend kept and switched by settings (chosen).** A spare Gmail account sends through its App password using `nodemailer`. It needs no domain and works for any recipient today. Cons: personal sender address, more spam folder risk, about 500 mails a day, a risk Google locks the account, and one more secret.
- **Option C: Gmail only, Resend removed.** Smallest code. Cons: moving to a domain later would need another code change, and it drops a decision spec 0003 already made and tested.

**Rationale.** Option B gets sign up working for family now without spending money, and keeps the long term choice open at the cost of a small switch in `src/lib/email.ts`. The switch is by environment variables, so the move to Option A later is a settings change and a redeploy. The volume of a private family app is far below Gmail's limits. The runner up is Option A, which is the better end state, and it stays the plan for later.

**Calls made without asking.** Gmail is chosen only when both `GMAIL_USER` and `GMAIL_APP_PASSWORD` are set, so a half set up file falls back to Resend instead of failing on a missing password. Gmail failures map to the same "We could not send the email, try again" message as before, and the logs name only the kind of failure ("gmail login refused" or "request failed"), never an address, body or password.
