# 0020. Invite by email

**Date**: 2026-11-25
**Status**: In Progress

## Summary

Today an invite is a link you copy and send yourself. This adds a way to send it for you, as a warm email that names you and asks the person to join. You can send it from three places: Circle search when no one matches, a new box in Settings beside the invite link, and New Moment when you tag someone who has no account. In the New Moment case the email is a second version that shows a heavily blurred picture from the Moment and the date it was shared, and the person is added to that Moment's Shared with list once they join. It reuses the existing one time invite link, the existing mail sending and the existing pending tag idea, so most of the work is wiring, one new email template and a small image blur.

## Requirements

**User stories**:
- As someone in Moments, I want to send an invite by email to a person who is not here yet, so that I do not have to copy a link and message it myself.
- As someone sharing a Moment, I want to invite a person I am tagging who has no account, so that they arrive to a Moment that is waiting for them.
- As the person invited, I want the email to say who asked me and why, so that I trust it and know what I am joining.

**Acceptance criteria** (the contract, each criterion is IDed and independently checkable):
- **AC-1**: In Circle search and in the Search sheet from the top bar, an "Invite by email" option asks for an email address (the old "Invite them instead" link in Circle search is gone). It shows under any finished search, also when something matched, because the match may not be who was meant (changed 2026-11-26). It reads "Not who you were looking for? Invite them by email" when there are results.
- **AC-2**: Sending a valid address from Circle search or Settings sends the first email (no Moment) from the inviter, with a one time invite link, and shows "Invite sent to the address".
- **AC-3**: The Settings invite page has an "Invite by email" box beside "Make an invite link". It behaves like AC-2. Making a link by hand still works exactly as before.
- **AC-4**: In the New Moment people picker, when no friend matches and an exact username lookup finds no one, an "Invite by email" row asks for an address. A valid, new address adds an invitee chip marked "Invite sent when you share".
- **AC-5**: When the Moment is shared, each invitee gets the second email, which names the inviter, says a Moment was shared with them on the Moment's date, and shows a blurred picture. Nothing is sent if the person cancels or Share fails. A Moment with no photo sends the same email with the picture left out.
- **AC-6**: The picture in the email is made on the server from the Moment's first photo, so heavily blurred that the photo cannot be made out, and is attached inside the email. The original and its signed URL never go in the email. If the picture cannot be made, the email is sent without it.
- **AC-7**: The email's link opens sign up with the address filled in. The person can change it, and the invite still works. An expired, used or cancelled link gives the same plain explanations as today.
- **AC-8**: A person invited while tagging is kept on the Moment as a pending invite. It gives no access. It counts toward the limit of 30 people, checked on the server across Shared with, pending friend tags and pending invites together. A cancelled or expired invite is removed from the list (on cancel) or ignored when counting (on expiry), so it never holds a slot. When that person confirms their email, they become Shared with on the Moment (if it still exists), become friends with the inviter, and the usual "tagged you" notification is written. Doing this twice changes nothing the second time.
- **AC-9**: When an emailed invite is accepted (the new account confirms its email), the inviter gets one notification, "name joined from your invite". It replaces the usual "accepted your friend request" notice for that person, so the inviter is told once. A copied link keeps the usual notice.
- **AC-10**: If the address already has a confirmed account, no invite email is sent. The inviter sees "They already have a Moments account" and an "Add as friend" button that sends a normal friend request (under the existing friend request limit) without showing the person's name or username. An address with an unconfirmed account is treated as having no account, and so is a person who would be refused as not found.
- **AC-11**: Limits: 10 invite emails per person per day, one per address per person per day, and at most 20 open emailed invites per person. Every address check (including a "has an account" answer) and every send counts toward the 10 a day, counted before sending with no refund if the send fails. The one per address rule counts only invites that were really sent. Each refusal says which limit and how to proceed. Emailed invites do not count toward the cap of 5 open copied links.
- **AC-12**: If the mail cannot be sent, nothing is lost. Circle search and Settings show an error and leave no open invite. At Share, the Moment is saved and each failed address is listed in the result, the inviter is told "We could not send the invite to the address" with a Try again button. Try again and Resend each make a new invite and cancel the old one (the token cannot be reused). Try again after a failure skips the one per address rule but uses the daily 10. Resend of an invite that was sent is refused for 24 hours. A double tap on Share saves one Moment and sends no second mail.
- **AC-13**: The address must be a valid email. It is stored lowercase on the invite and is never logged. The inviter's display name in the sender and subject cannot inject headers or markup.
- **AC-14**: Settings lists open emailed invites with the address, when it was sent, Resend and Cancel. Copied links keep their current list and rows.

## Decision

**Chosen option**: Option 1: Add the address and Moment to the existing invite record

An emailed invite is an ordinary invite that also remembers the address and, for the tagging case, the Moment, and the Moment remembers the invite until the person joins.

## Rationale

The reasoning, the options weighed and the context are in [rationale.md](rationale.md).

## Feature design

**Data model sketch** (additions only, nothing is removed or renamed):

| Entity | Field | Type | Notes |
|---|---|---|---|
| Invite | `email` | string, lowercase, optional | Set only for emailed invites. Missing means a copied link. |
| Invite | `momentId` | ObjectId to Moment, optional | Set only when sent with a tag. |
| Invite | `emailSentAt` | Date, optional | Set after the mail went out. The "once per address per day" rule counts only invites with this set. |
| Moment | `pendingInviteIds` | ObjectId[] to Invite, default [] | Gives no access. `companionIds` plus `pendingCompanionIds` plus `pendingInviteIds` is at most 30. |
| Notification | `type` | adds `invite_accepted` | Actor is the new person. |

Indexes: Invite `{ inviterId: 1, email: 1, createdAt: -1 }` (the daily rule and the list), Invite `{ momentId: 1 }` sparse (clean up when a Moment goes), Moment `{ pendingInviteIds: 1 }` sparse (find tags at confirmation). Run `pnpm db:indexes` after.

**State transitions** (an invite): made (and mailed) → used (sign up) → friendship made when the new account confirms its email. It can also be cancelled by the inviter or expire. A Moment's pending invite becomes a Shared with person at the same confirmation step.

**API surface** (Server Actions in `src/app/actions/circle.ts`, rules in `src/lib/data/invites.ts`):

| Action | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|
| `checkInviteEmailAction` (picker, before Share) | email | `ok` or `exists` or `sent_today` | session | invalid address, throttled |
| `sendInviteEmailAction` (search, Settings) | email | `sent` or `exists`, expiry | session | invalid address, daily limit, already sent today, open cap, mail failed |
| `addFriendByEmailAction` (the Add as friend button) | email | friendship status | session | not found, throttled |
| `resendInviteEmailAction` (list Resend, and Try again after Share) | invite id or Moment id and address | `sent` | session, inviter only | not found, limits, mail failed |
| `createMomentAction` (changed) | adds `inviteEmails: string[]` (lowercased strings only, deduped, at most 30 minus the people already tagged, each a valid address) | With invitees: returns `{ status: "shared", momentId, inviteResults }` and the screen navigates itself (today it redirects, which cannot carry results). Without invitees: unchanged | session | as today, plus the per address results. A repeat save looks up the invites already made for that Moment and returns them, sending nothing again |

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Send invite email | Inviter name in body, subject and sender | `User.displayName` of the session user, with `<`, `>`, quotes and line breaks removed for the sender and subject |
| Send invite email | "Inviter first name" | The first word of `User.displayName` (there is no first name field) |
| Send invite email | Sender | The address part of `EMAIL_FROM` (or the Gmail account), rebuilt as `"{name} via Moments" <address>` with the name quoted and capped in length. Gmail may still rewrite the address, never the name |
| Send second email | Which photo | The Moment's keepsake with the lowest `_id` and no `echoId` (the order photos are shown in) |
| Send invite email | The link | New token from `generateToken`, link built by `inviteLink` from `APP_URL` |
| Send invite email | "Works for N days" | `LIFETIME.inviteMs` in `rules.ts` |
| Send second email | Moment date | `Moment.eventDate`, written the same way the app writes it elsewhere (`formatEventDate`) |
| Send second email | Blurred picture | The Moment's first photo, in the order shown on the Moment, read from the private bucket by its storage key |
| Sign up prefill | The address | `Invite.email`, returned by `checkInvite` |
| Per address and daily limits | Counts | Invite rows by `inviterId`, `email` and `emailSentAt`, and `consumeDailyRate` with a per person daily key (see the Follow up on why it is not `consumeRate`) |
| Joined notification | Who joined, who to tell | The invite's `usedById` and `inviterId` at confirmation |

**Key invariants**:
- An emailed invite is a normal invite: one use, 7 days, hash only, never shown again.
- A pending invite on a Moment never gives read access.
- An address with a confirmed account is never mailed an invite.
- The mail service is called only after the Moment (and its invites) are saved, and a mail failure never undoes a saved Moment.
- No log line carries an address, a token, a link or a body.
- A Moment's invites and their pending ids are written after the Moment itself, and undone the same way if that fails. The mail is sent after both are saved.
- Confirming an email resolves pending invites in the account code, which looks up the invite the new account used (`usedById`), not in `tags.ts` (which must not import `moments.ts`).

**Security model**:
- Only a signed in person can send, and only for themselves. Only the Moment's author can attach an invite to it, checked in the data layer from the session.
- The address is the inviter's input and is treated as untrusted: validated, lowercased, length capped, never placed in a header.
- The inviter's display name is untrusted text. In HTML it is escaped by React Email. In the sender name and subject, characters that could break a header are removed.
- Spam and abuse: the daily limits in AC-11. The first email, and the footnote in both, say who asked and that ignoring it does nothing.
- The blurred picture is made from the private original on the server. It is shrunk to about 24 pixels wide and then enlarged and blurred, so no detail survives, and it is attached (not linked). A public link or a signed URL is never put in the email.
- Telling the inviter an address has an account is the one deliberate leak. It is limited to a yes or no, one address at a time, and every check counts toward the 10 a day, so it cannot be used to scan many addresses.

**Configuration required**: none new. It uses `APP_URL` and the existing Gmail or Resend settings. The release gate on feature 26 still applies: Resend's shared test sender only delivers to the account owner, and Gmail has a daily cap, so a verified sending domain is needed before this goes to family.

**Email wording** (two versions, one React Email component with a variant, inline styles only, plain text copy beside the HTML):
- **First email** (no Moment). Subject: "{Inviter first name} wants to share a moment with you". Body: "{Inviter name} would love to share a moment with you. They keep the moments that matter in Moments, a private place for family and close friends. There are no strangers, no ads and nothing public. {Inviter first name} has saved a place for you." Button: "Join {Inviter first name} on Moments". It then says it takes about a minute, that they will be connected from the start, and signs off "The Moments team".
- **Second email** (with a Moment). Subject: "{Inviter first name} shared a moment with you". Body: "{Inviter name} shared a moment with you on {Moment date}." Then the blurred picture (left out when the Moment has no photo), then the same private place paragraph, and the button "See the moment".
- Both end with the link pasted in full, "You got this email because {Inviter name} entered your address. If you would rather not join, you can ignore it and nothing will happen. The link works once and expires in 7 days." The sender name is "{Inviter name} via Moments".

**Critical test scenarios** (each maps to an acceptance criterion):
- Happy path: send from Settings, the mail service gets the first email with a working link, the invite stores the lowercase address, verifies **AC-2**, **AC-3**, **AC-13**.
- Happy path: share a Moment with an invitee who has no account, the second email carries the date and a picture, the person signs up and confirms, and the Moment now lists them as Shared with, verifies **AC-5**, **AC-6**, **AC-7**, **AC-8**.
- Happy path: the inviter gets one "joined from your invite" notification, verifies **AC-9**.
- Edge: a Moment with no photo sends without the picture, and a photo that cannot be read still sends the email, verifies **AC-5**, **AC-6**.
- Edge: the address has a confirmed account, nothing is mailed, Add as friend sends a request; an unconfirmed account does not block, verifies **AC-10**.
- Failure: the daily, per address and open invite limits each refuse with their own message, and copied links are unaffected, verifies **AC-11**.
- Failure: mail fails at Share, the Moment is saved, Try again replaces the invite, verifies **AC-12**.
- Failure: a display name or address with line breaks or markup cannot change a header or the HTML, verifies **AC-13**.
- Auth: someone else's Moment id cannot get an invite attached, and a pending invite gives no read access, verifies **AC-8**.

## Build plan

Approach: Skateboard (the thinnest usable whole first, then grow). The whole of the no Moment email comes first, then the tagging email on top of it.

1. Data: add the three Invite fields and their indexes, `createEmailInvite` with the address check, the per address daily rule, the open cap of 20 and the per person daily limit (a `consumeDailyRate` that takes a one day window), and new error codes with messages in `src/lib/messages.ts`, satisfies **AC-11**, **AC-13**.
2. Mail: extend `email.ts` to send a sender name and an inline attachment on both services, and add the invite email component with its two variants and the plain text copy, satisfies **AC-2**, **AC-5**.
3. Actions and the two no Moment entry points: `sendInviteEmailAction`, `addFriendByEmailAction`, the "Invite by email" box in Settings beside the link button, and the option in Circle search, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-10**, **AC-12**.
4. Sign up: `checkInvite` returns the address and sign up prefills it, still editable, satisfies **AC-7**.
5. Settings list: show emailed invites with address, sent date, Resend and Cancel, keep the copied link list as is, satisfies **AC-14**.
6. The blur: a storage read for one object and a `sharp` function that makes the small blurred JPEG (shrink to about 24 pixels wide, enlarge, blur), failing open to no picture, satisfies **AC-6**.
7. Tagging, data side: `Moment.pendingInviteIds` and its combined limit of 30 checked on the server, `createMomentAction` accepts `inviteEmails`, writes the invites after the Moment and sends after both are saved, returns per address results and survives a double tap, resolve pending invites at email confirmation (idempotent, skipping a deleted Moment), pull the id on cancel, and the `invite_accepted` notification replacing "friend accepted" for emailed invites, satisfies **AC-5**, **AC-8**, **AC-9**, **AC-12**.
8. Tagging, screen side: the "Invite by email" row and invitee chips in the people picker, `checkInviteEmailAction` before Share, the per address failure line with Try again, satisfies **AC-4**, **AC-12**.
9. Tests for each scenario above, the doc notes in `src/lib/data/AGENTS.md` and `src/components/circle/AGENTS.md`, and a manual run of both emails through the real mail service, satisfies **AC-1** to **AC-14**.

## Consequences

**Positive**:
- Inviting a person is one step, and the tagging email makes a real Moment the reason to join.
- All the invite safety (one use, expiry, cancel, hashed token) is reused, not rebuilt.
- The photo never leaves the private bucket in readable form.

**Negative / tradeoffs**:
- Invite rows now hold an email address until 30 days after expiry.
- Saying an address "already has an account" tells the inviter that fact. It is limited, but it is real.
- The tag is tied to the invite link. If the person signs up some other way, they are not added to the Moment, and the author has to tag them again.
- Gmail and Resend both limit daily sending, and a mail the app sends for a user comes from the app's address, not theirs.
- An invitee who has an existing account and is added as a friend is not tagged on the Moment, because the client never learns their id. The author tags them after they accept.

**Neutral**:
- Deleting a Moment leaves its invite open (the person can still join), but removes the tag.
- A new notification type, a new email component and a small image step are added.
- Existing invites have no address and read as copied links.

## Follow-up

- [x] Add `invite_accepted` text and the doc notes in `src/lib/notification-text.ts` and the two AGENTS.md files during the build.
- [x] As built, the daily count uses its own collection (`DailyAttempt`, `models/daily-attempt.ts`, rows kept 25 hours) and `consumeDailyRate`, not a window setting on `consumeRate`, because `LoginAttempt` rows are deleted after 15 minutes. Run `pnpm db:indexes` once after deploying.
- [x] As built, `sharp` moved from dev dependencies to dependencies, because the server needs it for the blur.
- [x] As built, the New Moment picker checks an address (counting once toward the 10 a day) and Share counts it again, so tagging by email works out to about 5 new people a day, not 10. Change it if that is too tight.
- [x] As built, the Search sheet shows a person who is not a friend with Add as friend, Cancel or Accept (the shared `PersonResultRow` in `circle-search.tsx`), because a profile page opens only for a friend.
- [ ] The picture is read from the Moment's small copy (`thumbKey`), not the original, which is enough because it is shrunk to a few pixels. Check on a real phone photo that the thumbnail is never so small it fails.
- [ ] Decide later whether an existing account that accepts a friend request from the Add as friend button should be tagged on the Moment automatically.
- [ ] Before family use: a verified Resend sending domain (the release gate on feature 26), and check the Gmail daily limit if Gmail stays in use.
- [x] The scope row wording follows the rename to Shared with.

## Migration plan

**Strategy**: no migration needed. The new fields are optional and the new list defaults to empty, so every existing invite and Moment keeps working. Old invites have no address and read as copied links.
**Phases**:
1. Deploy the model and indexes, then run `pnpm db:indexes`.
2. Deploy the actions and screens.
**Rollback**: revert the deploy. The extra fields are ignored by the old code, and any emailed invite already sent still works as an ordinary one time link.
**Risks**: a mail service problem blocks emails (Moments and copied links are unaffected), and the daily limits are per person, so a very large family sending in one sitting may hit them.
