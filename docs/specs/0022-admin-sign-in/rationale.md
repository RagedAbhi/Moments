# 0022. Admin sign in at /admin: decision record

## Context

Spec 0021 keeps deleted Moments, Echoes and accounts for at least 180 days and ships the functions an admin uses to read, restore and extend them. Those functions answer only to an actor of kind `admin` or `system`, and no admin identity exists. The scope (feature 31) asks for a separate admin login at `/admin`, its own accounts, a short session, a strict attempt limit and a second step, with nothing visible to anyone else.

The forces:
- **Whoever opens this door can read every private photo and word in the app.** It is the most valuable target in a family app, so it needs more care than the normal sign in.
- **The normal sign in is built for convenience** (a 400 day cookie, one password). That is the wrong strength and the wrong lifetime for admin.
- **One person will use it,** the owner, from a few devices. Team features such as roles and invitations are not needed now.
- **The stack already has the parts:** an Atlas database, argon2 password hashing (`password.ts`), a throttle on wrong tries (`LoginAttempt`), single use tokens (`tokens.ts`), mail through Gmail or Resend (`email.ts`), and a Node proxy (`proxy.ts`). Mail has no verified sending domain yet.
- **Compliance:** the admin can later see personal data of family members. India's IT Rules 2021 and the DPDP Rules 2025 point to controlled and logged access, and the owner wants every sign in kept.

Without a decision, features 32 to 35 would have to invent who "the admin" is, and the retention functions stay unreachable.

**Update, 2026-11-26.** The first version of this spec hid the whole area behind a private address (`/admin/<secret>`) so that strangers could not tell it exists. Building it showed the cost. Next.js 16 with Cache Components sends the first part of a page before a database check can set a status, so a made up cookie got a 200 where a stranger got a redirect, which gave the area away. Fixing that needed more machinery (a signed cookie checked in the proxy), and the secret address itself had to be set in two places, kept in a bookmark and typed correctly. The owner chose to drop the private address and show the sign in page at `/admin`.

## Options considered

### Option 1: A separate admin account, session and sign in, shown at /admin (chosen)

Admins are their own collection, with database sessions, a password plus an emailed code, and remembered devices that skip only the code. The sign in form is the page at `/admin`, open to everyone, and the home page replaces it once a live admin session exists.

**Pros**:
- A normal account can never become admin: there is no flag to flip and no shared session.
- Reuses what exists (hashing, throttle, tokens, mail, proxy), so nothing new is installed.
- Database sessions give a real 30 minute idle rule, instant sign out and a list of devices.
- Nothing to remember or keep secret, and the least code in the proxy and the page.

**Cons**:
- More to build than a flag: five collections, two commands, two cookies.
- The code depends on mail working.
- The page can be found, so bots will try passwords, and anyone who knows the username can lock the owner out of a new device for 15 minutes.

### Option 5: The same, hidden behind a private address (the first version of this spec)

The proxy makes everything under `/admin` look like a missing page, and the sign in form lives at `/admin/<secret>`.

**Pros**:
- Strangers cannot tell an admin area exists, so the cheapest attack (finding the door) is gone.

**Cons**:
- Hiding properly under Cache Components needs a signed cookie checked in the proxy; with a plain cookie a made up value is told apart from no cookie (found while building).
- The secret must be set in the host settings and `.env.local`, kept in a bookmark, and typed without mistakes; a wrong value makes the whole area look dead.
- More proxy and page code, and more tests, for a secret that is one more thing to lose.

### Option 2: An `isAdmin` flag on `User`, reusing the normal session

The owner's normal account gets `isAdmin`, and `/admin` checks it.

**Pros**:
- Almost nothing to build.
- One sign in to remember.

**Cons**:
- A stolen normal password or 400 day cookie opens the admin area.
- Any bug that lets one write to `User` could make an admin.
- No short session and no second step without bolting them on.
- Fails the scope's "a normal user account can never become admin".

### Option 3: Put a gate in front of the app (Vercel protection, HTTP basic auth, or a hosted identity provider)

Use the host's password protection for `/admin`, or an outside provider such as a hosted sign in service.

**Pros**:
- Less code, and a vendor handles the second step.

**Cons**:
- Host protection covers whole deployments, not one path, on most plans, and cannot record sign ins in your database.
- A provider is a new dependency and cost, for one user.
- Per attempt records and the lock would sit outside your data, hard to join with the audit trail in feature 32.

### Option 4: Admin account with an authenticator app (TOTP) as the second step

Same as Option 1, but the second step is a 6 digit code from a phone app, with recovery codes.

**Pros**:
- Does not depend on mail or on a safe mailbox.
- Phishing of the mailbox does not help.

**Cons**:
- More to build (setup screen, QR code, recovery codes) and one more secret to lose.
- The owner chose the email code, which matches the scope text.

## Decision

Option 1, with the private address dropped (the first version of this spec chose Option 5).

## Rationale

The deciding force is that the admin can read everything, so its strength must not depend on the normal sign in. Option 2 shares the user's password and a 400 day cookie, which breaks the scope's own rule; Option 3 puts the log of attempts outside your data and adds a vendor for one person. Option 1 costs more code, but every part is something the app already does (hashing, throttling, single use tokens, mail), so the operating cost is near zero and nothing new has to be run at 2am.

The owner picked the email code over an authenticator app because it matches the scope and needs no setup. The weaker point is the mailbox and mail delivery, so the spec adds three guards: codes are short lived, single use and limited to 3 per 15 minutes; the remembered device skips only the code, never the password, and lasts a fixed 30 days; and the only recovery is a command on the owner's own machine, so there is no web path an attacker can use to reset it. A later move to TOTP is listed as a follow up.

The private address (Option 5) was the first choice, as a second lock for the cost of one bookmark. Building it showed the second lock was weaker and dearer than planned: a plain cookie lets anyone tell a made up value from no cookie, a proper fix needs a signed cookie in the proxy, and the secret itself is one more thing to set, keep and mistype. The password, the emailed code, the attempt limits and the record of every try are what actually protect the admin, and they are the same with or without the address. So the open page at `/admin` wins on simplicity, and the spec says plainly that it is public and what that costs (more guesses, and a possible 15 minute lockout of a new device, cleared by `pnpm admin:unlock`).

## Notes for the build

- The proxy runs on the Node runtime in Next.js 16, and its guide says the check there is optimistic. Under the open page it does no admin check at all: it only lets `/admin` through, adds the headers and the keyed header. The page and the actions check the database.
- The caller's own `x-moments-admin-gate` header is removed on every request before the proxy sets its own, because a Server Action can be posted to any address with an action id. The value is an HMAC, so it cannot be guessed.
- Do not list `/admin` in `robots.txt` (it would point at the page for no gain). Use the `X-Robots-Tag` header instead.
- The `(console)` route group, the internal `/admin/sign-in` page and `instant = false` existed only for the hidden door and are removed.
