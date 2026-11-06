# 0003. Rationale: Sign up, sign in and recovery

Build spec: [index.md](index.md)

## Context

> ⚠️ Premise note: Open sign up and email recovery have a catch. Open sign up lets strangers create accounts, and Resend can only mail the account owner until a sending domain is verified. So self service email reset will not work for family members at first, and friend reset becomes the main recovery path. This spec builds both and says so plainly, rather than assuming email works. Spec 0001 also assumed no accounts, and spec 0002 already reversed that, so this spec replaces the Circle Key entry rows of 0001.

Moments is a private place for a family and close friends, used on laptops and as an installed iPhone app. Spec 0002 designed real accounts (username, password, friends, a session version) but left the screens, the session and the recovery flows open. Scope feature 4 now asks for sign up, sign in and recovery.

Forces that shaped the choice:
- The team is one person building in a day, so fewer moving parts beat flexibility.
- The account data is already designed by hand in 0002, including `sessionVersion`, so the session approach must fit that model.
- People are not technical and often have no email they want to share. A recovery path that needs an email fails some of them.
- Installed iPhone apps keep their own cookies and are used for months, so sign in must last long and must not be annoying.
- The Next.js version in the project (16) renamed middleware to proxy and recommends checking sessions in a data access layer, not only at the edge of the request.
- Nothing can be sent to other people by email until the owner has a domain.

Not deciding means each screen would invent its own session handling, and the weakest one decides how safe the app is.

## Options considered

### Option 1: Own screens on a sealed cookie session (`iron-session`) with Resend

Server Actions for every form, a sealed cookie holding the person id and session version, a server check on every request, Resend for mail, and a friend issued reset link for people without email.

**Pros**:
- Fits the 0002 users model and `sessionVersion` exactly, so "sign out everywhere" is one number.
- Small: one session file, one proxy file, a few pages. Already chosen in 0001.
- No auth vendor, no second user table.

**Cons**:
- More code to write and test than a library, including the token and throttle rules.
- Security mistakes are ours to avoid, so tests matter.

### Option 2: An auth library (Better Auth or Auth.js) with its own tables

Hand sign up, sessions and email flows to a library.

**Pros**:
- Less code for password reset, email verification and sessions.
- Maintained by people who track security fixes.

**Cons**:
- It wants its own user and session tables, which clashes with the `users` collection and `friendships` already designed in 0002. Linking the two adds code anyway.
- Another dependency that changes quickly, on a stack where versions already move fast.
- Friend issued reset links are not a built in feature, so that part is custom either way.

### Option 3: Database session rows

Store each session in a `sessions` collection and put only an id in the cookie.

**Pros**:
- One session can be revoked alone, and "list my devices" becomes possible.

**Cons**:
- More collections, indexes and cleanup for a feature nobody asked for. The session version already revokes all other devices at once.
- A database read is still needed on every request, the same as Option 1.

## Decision

Option 1. See `index.md`.

## Rationale

The deciding force is the 0002 data model. It already owns users, password hashes and `sessionVersion`, so a library (Option 2) would duplicate it, and database sessions (Option 3) would add a collection to get a capability, per device revocation, that this group does not need. A sealed cookie plus one indexed read per request gives instant sign out everywhere with the least new surface, and it matches what 0001 already accepted. The Next.js 16 docs recommend exactly this split: a quick optimistic check in `proxy.ts` and the real check in a data access layer.

Open sign up was chosen by the engineer over invite only. The consequence is spam accounts, so the spec adds a per IP sign up limit and relies on 0002's exact username friend lookup, which means a stranger cannot see or reach anyone. The runner up for spam control, a bot check, adds a third party service and widget and was not worth it for a family app.

For people who forgot their password and never added an email, a friend issued link was chosen over requiring an email at sign up or accepting loss. It uses trust the family already has and needs no service. The engineer limited it to accounts with no verified email, so an account with working email cannot be overridden by a friend, and chose a short 1 hour life and a notice to the owner, which together make misuse visible. The tradeoff, that a friend can take such an account, is accepted knowingly for a private group.

Resend was chosen for email because it has a small API, a React Email template path, and a free tier that fits a family. The honest limit is that with no domain it only mails the account owner, which is why friend reset matters so much at first. Postmark has stricter approval, Amazon SES has more setup than a one day project wants, and Brevo has a less polished developer experience.

Sending an `x-forwarded-for` IP for limits means one household shares a lockout. That was accepted in 0001.

## Email service options (as of my knowledge, check current free limits)

| Service | Note |
|---|---|
| Resend | chosen. Simple API, React Email, free tier. Needs a verified domain to mail others |
| Postmark | very reliable, small free tier, stricter approval |
| Amazon SES | cheapest at scale, sandbox and domain setup |
| Brevo | free plan with SMTP and API, less polished developer experience |

No web check was run for this spec (References: none). Verify current Resend free limits before relying on them.
