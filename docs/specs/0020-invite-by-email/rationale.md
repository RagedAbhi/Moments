# 0020. Invite by email (rationale)

The decision record for [spec 0020](index.md): why it was decided this way. The build spec is `index.md`.

## Context

An invite is a one time link, made on the Settings invite page, that works for 7 days (spec 0005, `src/lib/data/invites.ts`). The person who made it copies it and sends it by hand. The invite stores no address, because it is not tied to a person. Sign up through it makes the two people friends once the new account confirms its email (spec 0017).

Circle search already ends with "Invite them instead", which only points at that Settings page. New Moment lets you tag friends, and a person you sent a friend request to (a pending tag, spec 0006). It cannot tag someone with no account at all, because a tag is a user id and that person has none yet.

Mail is sent from `src/lib/email.ts`, through Gmail or Resend, with one plain React Email template. Photos stay private: signed URLs only, in a private bucket (spec 0007). Moments cannot be edited after sharing. An email sent to a stranger from the app's address is the main abuse risk, and the app's own sending reputation is the thing to protect.

## Options considered

### Option 1: Add the address and Moment to the existing invite record

An invite gets two optional fields, the address it was mailed to and the Moment it came with. The Moment keeps a list of pending invite ids next to its pending friend tags. The one time link, expiry, cancel and sign up redemption all stay as they are.

**Pros**:
- Reuses redemption, expiry, cancel and the sign up path, which are tested.
- One place lists and cancels every kind of invite.
- The tag is tied to the invite, so only the person who got the link can fill it.

**Cons**:
- Invite rows now hold an email address, which is personal data to expire and protect.
- The Moment model grows a second pending list.

### Option 2: A separate collection for email invites

A new EmailInvite record that points at an Invite and carries the address and Moment.

**Pros**:
- Keeps the address away from the invite model.

**Cons**:
- Two records to create, cancel and expire together, with no benefit for a family sized app.

### Option 3: Send the mail and store nothing

The link is created and mailed, and nothing records the address or the Moment.

**Pros**:
- Most private.

**Cons**:
- No per address daily rule, no list, no resend, no prefilled sign up, and no way to attach the tag. It cannot meet the Moment promise in the second email.

## Rationale

The invite already does every hard part: a secret token stored only as a hash, one time use that survives two people clicking at once, 7 day expiry, cancel by the inviter, and friendship at confirmation. Option 1 adds the two facts a person needs (who it was sent to, which Moment it came with) without a second thing to keep in step. The tag has to wait for someone with no id yet, and the invite is the only thing that will become a person, so the Moment points at the invite. Tagging by address (not chosen) would match whoever signs up with that address, which is the wrong person if they use another email.

The address is kept because the daily rule, the list, Resend and the prefilled sign up all need it. It is deleted with the invite 30 days after expiry through the invite's existing time to live index, so it does not outlive the invite.

Telling the inviter that an address already has an account (chosen over saying the same thing either way) lets the box be used to check whether an address is registered. The limits in AC-11 and the fact that nothing about the person, not even their name, is shown keep that to a yes or no, one address at a time, 10 a day.
