# 0023. Admin audit trail: rationale

## Context

Release 5 keeps deleted things for a set time (spec 0021) and gives the owner a private admin area (spec 0022). Both promise a record: 0021 leaves "recorded by the audit trail in feature 32" comments in `restoreDeleted`, `extendPurge` and `restoreAccountAsAdmin`, and 0022 saves sign in events in `AdminEvent`, a collection that holds admin sign in only and has no field for an item or a person.

The owner may one day be asked by a court or an authority what happened to an account or a Moment. The answer needs a record that was written at the time, names who did it and to what, holds no copy of anyone's words, and shows when someone has altered it. The log is also a store of personal data in itself (addresses, browser strings, who deleted what), so it needs a keep time and an end, which the scope sets at one year for logs.

Forces: one admin and a small circle (low write volume), MongoDB Atlas without a guaranteed transaction habit in this code base, a data layer that already carries an `Actor` for deletes, and a rule from the scope that content must be really erasable.

## Options considered

### Option 1: One new `AuditEvent` collection, one hash chain, fail closed

One log for admin actions and user activity. Each line carries a number and the hash of the line before it (HMAC with its own secret). A line is written before an admin change or a delete, and the change stops if the line cannot be written.

**Pros**:
- One search answers "everything about person X" across admin and user activity.
- A changed or removed line breaks the chain and the check names it.
- No content copied, so erasure still works.

**Cons**:
- One extra write per delete or admin change, and a log outage blocks them.
- A single chain makes parallel writes retry.
- Tamper evident, not tamper proof against someone with the key.

### Option 2: Grow `AdminEvent` into the audit log

Add the missing fields (item, people, reason) to the sign in collection and write everything there.

**Pros**:
- Fewer collections.
- The home page already reads it.

**Cons**:
- `AdminEvent` is shaped around admin sign in (no item, person or reason; user activity does not fit) and its home page, lock rules and tests were just built on that shape.
- Reshaping them risks the sign in feature for no gain in what the owner can ask.

### Option 3: Two logs, admin actions and user activity apart

An admin log kept longer and tightly locked, and a user activity log with its own keep time.

**Pros**:
- Different keep times and access are natural.
- A flood of user lines cannot bury admin lines.

**Cons**:
- "Everything about person X" needs two queries and two chains to check.
- The keep times are already decided as one year for both.

### Option 4: Rely on database features only (an append only role, or change streams to a second store)

Ask Atlas to refuse edits, or copy every write to another system.

**Pros**:
- Strong protection if the platform enforces it.

**Cons**:
- Depends on plan and setup choices outside the code and outside the repo's tests.
- Adds an operations piece a one person team must keep running.

## Rationale

Option 1 fits the forces. The scope's "done when" wants one log searchable by person, item and date, with no screen or action able to change a line. One collection and one search keep the page small. The chain is the cheapest way to make a database only change visible: a few lines of HMAC code, no new service, and a check anyone can run. Option 2 would put the log on the shape of the thing that was built for something else; Option 3 doubles the check and the search for a difference in keep time that the owner already chose to treat the same; Option 4 moves the promise out of the repo.

Fail closed was chosen by the owner for admin actions and deletes: a log line that is missing is worse than a delete that has to be tried again, because the record is the reason the log exists. Sign in lines are best effort so a log problem cannot lock people out. Writing the line first and adding an `action.failed` line when the action then fails keeps the log honest in both directions.

The next number is read from the newest line and protected by a unique index, so a crash cannot leave a gap that would look like tampering (a counter row would). `AUDIT_SECRET` is its own setting because the session secret is the kind of value that gets rotated, and a rotation must not break the proof. The owner's choice of one year means old lines must go one day, which a chain forbids unless the removal records where the chain was cut; the anchor row is that record, and feature 35 owns the removal.

The owner asked for a one year keep time and that sign in lines carry an address. The scope's own note says the activity log should be kept longer than the content, and one year is longer than the 180 day content default, so both hold. A longer time is easy to choose later.

## Evidence

- The 0021 spec leaves the audit calls as comments in `restoreDeleted`, `extendPurge`, `restoreAccountAsAdmin`; `DeletedItem.extensions` stores who extended, as a stopgap until this log exists.
- The 0022 spec saves every admin sign in event forever in `AdminEvent`; its walk test already forbids editing or deleting an `AdminEvent`, and this spec reuses that approach.
- There is no standalone Keepsake delete in the data layer today: `Keepsake.deleteMany` runs only inside Moment and Echo archive and upload cleanup.
