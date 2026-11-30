# 0026. Scheduled permanent purge: rationale

## Context

Specs 0021 and 0025 moved every delete into a private archive with a purge date 180 days away, and gave holds one question to ask, `isHeld`. Nothing erases anything yet, so private words and photos that people asked to remove stay forever. That breaks the promise the app makes and the data minimisation the Indian rules expect (IT Rules 2021, DPDP Rules 2025).

The job has to run without a person remembering it, on the host the app already uses (Vercel Hobby, MongoDB Atlas M0, Backblaze B2). It touches the most destructive operation in the app, so the forces are safety first: a held item must survive, a wrong run must be small and visible, and a half finished erase must never leave a Moment with missing photos that someone can restore.

Two places can quietly keep data after the app has erased it: Backblaze B2 keeps older versions of a file by default (a normal delete only hides the file), and a database host can keep backups. The decision has to say what happens at each.

If this is not decided, the archive grows forever, the retention date means nothing, and a legal hold has nothing to protect against.

## Options considered

### Option 1: Daily Vercel Cron to a protected route, capped, claim then erase, dry by default

One cron entry calls a route once a day. The route runs a data layer function that finds due rows, checks holds, claims each row, erases its files (every version), writes a stub, then deletes the row. A switch in the environment turns erasing on. An admin page shows runs and a preview.

**Pros**:
- Nothing new to run: the host already has cron and the app already has the data layer, audit trail and mail.
- The claim marker makes holds, restores and a crash safe against each other.
- Dry by default and a daily cap keep a mistake small and visible.

**Cons**:
- Hobby cron runs once a day within the hour and cannot tell you it did not run.
- The route is a public address protected only by a secret.
- Function time is limited, so a big backlog takes several days.

### Option 2: A scheduled GitHub Actions workflow that calls the same route

The same code, triggered from GitHub on a schedule.

**Pros**:
- An exact time and a run history, easy to start by hand.

**Cons**:
- A second place holds the secret and a second service has to stay healthy.
- Adds a dependency outside the host for no gain at this size.

### Option 3: Run it by hand from the admin console

No schedule: a button starts the purge.

**Pros**:
- No public route and no secret.

**Cons**:
- If you forget, nothing is erased, which breaks the retention promise.
- Puts the most destructive action behind a click that is easy to mis press.

## Rationale

Option 1 fits the forces. It adds no service, it reuses the audit trail, the data layer and the mail setup, and the host's cron is free on Hobby. The weak points (a secret protected route, one run a day) are covered by the bearer check with a constant time compare and a refusal to run without a secret, and by the banner for a stale job. Option 2 adds a second operator surface for no real benefit. Option 3 trades a safety problem for a reliability problem: a promise that depends on remembering is not a promise.

The claim marker is the heart of the design. A purge that reads a list and then erases can race with a hold being placed or an admin restoring the item. Spec 0025's `placeHold` creates the hold first and raises `purgeAfter` a moment later, so a purge that checked `isHeld` before claiming could still erase a held item. The cross check caught this. The order is therefore claim first, then check `isHeld` and release the claim if it says held. After the claim, holds (which are undone), restores (which take their own guard before inserting anything) and extensions are refused, so the erase can finish without ever leaving a restorable item with missing photos. The audit stub is written after the files are gone and before the row is deleted, which keeps the rule "no line, no erase of the record" and makes every step safe to repeat. The engineer chose this order of work in the interview, and the one place it differs from spec 0023's "line first" habit is on purpose: the claim is the durable intent, and a stub that says done before the files are gone would be a false statement if the erase then failed.

For files, the engineer chose to delete every version in code. Relying only on a bucket lifecycle rule would leave a wrong console setting as a silent copy of private photos. The code costs one listing and one delete per key and works whatever the bucket settings are. The engineer runner up was the lifecycle rule as a safety net, which can still be set at any time.

For accounts, the engineer chose a tombstone over erasing the row, because Echoes, likes, companion lists and audit lines elsewhere hold the person's id and must keep resolving to Former member. Erasing the row would make every reader cope with a missing user. The cost is a conditional required rule and a partial `username` index.

Dry run by an environment switch (and no Run now button) was the engineer's pick: a stored setting or a console button would put the destructive mode behind a login that is only as strong as the admin password, while an environment variable needs access to the host.

The cap of 100 items and 10 accounts per run, the one at a time guard with a 15 minute stale rule, the 36 hour missing run notice, a 400 day life for run records, and erasing restored history copies at their original date were settled by the author: they are small, reversible by editing a constant, and sized to a family app.

## References

None, by the engineer's choice for this spec.
