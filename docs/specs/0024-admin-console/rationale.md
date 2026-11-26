# 0024. Admin console: rationale

## Context

> ⚠️ Premise note: The answers ask for the console to read live private content (Moments, Echoes, photos, emails) with no audit line, while deleted items do leave one. The risk is that the log, whose job is to prove what happened, is silent about the most common kind of look. For a small family and close friends circle this is a reasonable tradeoff, and it was chosen on purpose. The safer framing for later is a lighter line for live reads. It is recorded in Follow-up so it is decided before Moments opens to more people.

Moments is a private place for family and close friends. Specs 0021 to 0023 gave it a retention clock, a locked admin door and a tamper evident log, but the owner has no screens to use any of it. Today the only way to look at a person, a Moment or a deleted item is a database tool or a script, and neither leaves a line in the audit log.

The owner needs to answer a report or a lawful request quickly: find the person, see what they wrote, stop harm by deleting, and undo a mistake. At the same time the owner must be unable to edit anyone's words or photos, and everything personal on screen is sensitive (names, emails, private writing, photos). Compliance context is India: IT Rules 2021 (180 day retention after takedown), CERT In log keeping, and the DPDP Rules 2025. This spec adds no new retention rule; it uses the clock from 0021 and the log from 0023.

Without this feature the data functions have no caller, the audit trail has no admin writes to record, and feature 34 (holds and requests) has nothing to attach to.

Workspace: single repo, one Next.js app. Stack from `AGENTS.md`: Next.js 16 App Router, React 19, Mongoose, Tailwind 4, iron session for people and a separate cookie for admins.

## Options considered

### Option 1: Server rendered pages over a new admin data module

Plain server components under `/admin`, reading through one data module that wraps the archive, audit and live collections, with three Server Actions for delete and restore.

**Pros**:
- Same pattern as the rest of the app and as `/admin/audit`; nothing new to learn or run.
- Photo links and private text are made on the server and never need a public or client side API.
- Easy to prove "cannot edit": the write surface is three functions.

**Cons**:
- Every filter change is a page load (a GET form), a little slower than a client app.
- No live updating of counts.

### Option 2: Client side admin app with admin API routes

A single page app that calls JSON routes for lists and actions.

**Pros**:
- Smoother filtering and no full page loads.

**Cons**:
- Adds a second way to write data, a JSON surface to guard, and client code that holds private data.
- More moving parts for one user. Rejected as complexity without a measured need.

### Option 3: Use the database's own tools (Atlas, Compass) with scripts

Skip building screens and keep using a database browser.

**Pros**:
- Nothing to build.

**Cons**:
- Leaves no audit line, shows hashes and tokens, and allows editing any field, which breaks the "cannot edit" goal and the proof trail.
- Hard on a phone and easy to slip on.

## Rationale

Option 1 fits the forces. One owner and a small circle means no scale pressure, so the simplest rendering model is the right one (boring beats clever). The key risk is not speed but trust: the console must be unable to edit and must leave a record. A narrow write surface of delete and restore, both going through functions that already write the audit line first, gives that by construction, and the walk test in AC-13 keeps it true as the code grows. Option 2 would add a second write path for no benefit, and Option 3 gives up the audit trail that specs 0022 and 0023 exist to build.

The engineer's choices shaped the design in four places:
- **Photos straight away, no per photo line.** Chosen over a blur step. The mitigation is the 15 minute signed link and the audit line that deleted item opens already write.
- **Live reads unlogged.** Chosen over a line per page. Accepted with the follow up above.
- **Delete and restore for Moments and Echoes only.** Account delete and restore stay with the person's own 14 day undo and feature 34.
- **No text search.** Keeps the admin from scanning everyone's private writing in bulk and avoids a text index.

**Sub decisions I made** (the engineer did not weigh in; each with its runner up):
- **One merged list for live and deleted rows**, ordered by "when it last changed" with a two source cursor merge. Runner up: a stored copy of the original made time on archive rows so lists order by creation; rejected because it needs a schema change and a backfill for no real gain at this size.
- **Reason type plus note**, stored as `adminReasonType`. Runner up: encode the type in the note text; rejected because it cannot be filtered or validated.
- **Sign ins read from the audit log**, no new storage, no IP shown. Runner up: show device and address history; declined by the engineer's answer.
- **15 minute photo links** through a new function rather than reusing the 48 hour link people get. Runner up: reuse `signedPhotoUrl`; rejected because a long lived link to a private photo sitting in an admin browser tab is exactly what the scope asked to avoid.
- **Counts read live, 25 row cursor paging** both as the engineer chose, matching the audit log and feeds.
- **Pending sign ups hidden** from People: they own nothing and delete themselves after seven days.
- **Delete is one step (type, note, button), no extra confirm dialog**, because it is reversible for 180 days and fully logged.

## Spec 0023 touch point

`archiveMoment` and `archiveEcho` currently write their `content.deleted` line without a reason. Spec 0023 AC-6 and AC-7 require admin changes to carry one. The console is the first admin caller, so this spec asks for that small change (note as the audit reason for admin actors, type in `detail`). It does not change any person facing delete.
