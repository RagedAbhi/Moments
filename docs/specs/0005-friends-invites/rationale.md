# 0005. Friends and invites screens: rationale

## Context

Specs 0002 and 0003 built the rules for friendships, requests, invites and the friend reset, but no screen uses them. Sign up already reads `?invite=` and the "Help them back in" button already exists but has no home. Pin a Moment needs friends to pick Companions from, and Echoes needs them for mentions, so nothing in Release 1 or 2 works for more than one person until this page exists.

Forces that shaped the design:
- Invite tokens are stored only as a hash (spec 0002), so a link can be shown once and never again.
- Friends are found by exact username only, so a lookup box is a small guessing surface that needs a limit.
- Notifications (feature 11) comes later, so a new request needs some other way to be noticed.
- The proxy currently redirects every signed in person away from `/sign-up`, which would swallow an invite link opened while signed in.
- The group is a family and a few close friends on phones and laptops, so simple beats powerful.

## Options considered

### Option 1: One Circle page with its own actions (chosen)

A top level `/circle` page with requests, friends, lookup and invites, on the existing data layer plus small additions.

**Pros**:
- One obvious place, and a nav item that Pin a Moment and Echoes can point to.
- Reuses every rule and test already written.
- Small: no new collections, services or secrets.

**Cons**:
- A new nav destination and badge to maintain.
- One page carries four jobs, which needs clear section order on a phone.

### Option 2: Put friends and invites inside Settings

Add sections to the existing settings page.

**Pros**:
- No new nav item.
- Least new routing.

**Cons**:
- Friends are used constantly, settings are not; requests would sit unseen.
- No natural place for a request badge.

### Option 3: Separate pages for Friends and for Invites

`/circle` for people and `/circle/invite` for links.

**Pros**:
- Each page is simpler.
- The invite flow has room to grow.

**Cons**:
- More navigation for a tiny feature.
- Two places to check for "what is waiting for me".

## Rationale

Option 1 fits a small private group best. Friends drive the whole product, so they earn a nav item, and putting requests at the top of that page with a count on the nav item answers the "nobody tells me" problem without waiting for Notifications. Settings (Option 2) would hide the one thing that needs attention. Separate pages (Option 3) add steps without a payoff at this size.

The smaller decisions follow the same rule of fewest moving parts:
- **Show the link once.** Storing tokens so they can be shown again would turn a database leak into live invites. Cancel and recreate costs the user ten seconds. Runner up: store the token encrypted.
- **Copy and the phone share sheet, no email.** Resend's shared sender only reaches the account owner until a domain is verified (spec 0003), so email invites would not work for anyone else. Runner up: copy only.
- **Lookup then confirm.** A two step flow prevents sending a request to a lookalike name. It costs one extra tap.
- **30 lookups and 10 requests per 15 minutes.** They reuse `consumeRate` and the `loginAttempts` table, so there is no new moving part. Runner up: no limit, since usernames are guessable by anyone who knows the family.
- **5 open invites.** Enough for a family event, small enough to read as a list. Runner up: one at a time, which blocks inviting two relatives in a row.
- **Let `/sign-up?invite=` through the proxy when signed in**, instead of a new `/invite/[token]` route. It keeps the link format that sign up and its tests already use. Runner up: a new route, cleaner links but more to change and retest.
- **Confirm before unfriend, with honest wording.** An undo would have to resend a request, so it would not be a true undo. The dialog says Moments stay, because that is the current rule.
- **Show `canHelp` as a flag only.** A friend must be able to help, but must never learn whether another person has an email (spec 0003).

Premise check: the topic is the right size for one spec. No known failure pattern applies.
