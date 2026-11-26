# 0025. Legal holds and authority requests: rationale

## Context

> ⚠️ Premise note: The answers rule out holds on live items, so a hold can only start after an item is deleted, which means it must be placed inside the retention window (180 days by default) or the item can be purged first. This is acceptable because every delete already keeps a full archive copy for that time, and it keeps the design simple. It does mean the owner must act within the window once a request arrives, and feature 35's dry run should warn about held candidates and about items close to purge that a recent request mentions. A person level hold was also left out, so "everything about person X" is done by holding items one by one (or a whole deleted account in one step).

Spec 0021 keeps deleted things for a set time and spec 0023 logs every admin step. Spec 0024 gave the owner screens to find, delete and restore. What is missing is the answer to a lawful request: a way to say "this must not be erased", to record who asked and why, to keep a purge date from arriving, and to hand over an exact copy. Until then the only protection is that the purge job does not exist yet.

The data in play is private writing, photos and the personal details of people, so the work touches regulated ground: India IT Rules 2021 (180 days after takedown and after account cancellation), CERT In log keeping, and the DPDP Rules 2025 (a person can ask for erasure, but some data must be kept). A request may come with a secrecy wish, so the app must not tell the person. All of this is a plan, not legal advice.

Feature 35 will erase data for good. If it ships without a clear hold check, a request could be defeated by a nightly job. This spec therefore defines the hold rule first, and the screens second.

Workspace: single repo, one Next.js app. Stack from `AGENTS.md`: Next.js 16 App Router, React 19, Mongoose, Tailwind 4, the admin session of spec 0022.

## Options considered

### Option 1: Two collections (requests and holds) with one shared "is it held" function

A request document holds who asked and when. A hold document ties one request to one target. The purge job asks one function.

**Pros**:
- Matches how requests arrive: one request, many items, many requests on one item.
- Holds and requests are append only records, which fits the tamper evident approach and gives a clear history.
- One source of truth for the purge job.

**Cons**:
- Two new collections and indexes.
- A hold on an account needs a rule for its batch of archive rows.

### Option 2: Hold fields on `DeletedItem` and `User`

A `held`, `heldBy` and `requestRef` on the existing rows, as spec 0021's note suggested.

**Pros**:
- No new collection, and a purge query could filter on one field.

**Cons**:
- Cannot say which request holds what, or hold one item for two requests.
- A release loses the history unless more fields pile up, and an account hold would mean writing the field on many rows.
- A stale flag could be copied or missed; one lookup collection is harder to bypass.

### Option 3: Holds only, no request records

A hold with a free text reason, and the details left in your own notes.

**Pros**:
- Fastest to build.

**Cons**:
- You cannot later show who asked, when and what, which is the whole reason for a hold.
- Rejected by your own answer that every hold needs a recorded request.

## Rationale

Option 1 fits the forces. Requests and holds are separate things with a many to many shape, and a lawful process needs a history, so append only documents are the natural fit and match the audit approach already in the project. A separate holds collection also gives feature 35 a single, simple, hard to bypass check. Option 2 would save a collection but cannot model two requests on one item or keep a release history, and it spreads one decision across many rows. Option 3 was ruled out by your answer.

The engineer's choices shaped the design in these places:
- **Deleted Moments, Echoes and accounts only; a request always required.** Keeps holds simple and always explainable.
- **No notice to anyone.** The app shows nothing and a held account's own restore fails like an expired one.
- **Release gives at least 30 days.** A release never causes an instant erase.
- **Request fields kept small** (authority and contact, summary, reference, date); no legal basis or secrecy flag, to keep the form short. The secrecy decision stays with the admin outside the app.
- **No edits, only dated notes; closing needs all holds released.** Matches the tamper evident log.
- **Exports are JSON with a fingerprint, for one item or one request, with no photo files.**

**Sub decisions I made** (each with its runner up):
- **One hold per deleted account covering its batch**, instead of one hold per row. Runner up: one hold per row; rejected because an account has many rows and a missed one would be purged.
- **Account extend moves `User.purgeAfter` and every batch row together** (the existing `extendPurge` on a friendship row only moves that row, so it would leave the account row to be purged). Runner up: leave 0021's function alone and call it per row; rejected because it misses `User`.
- **Refuse restore while held**, with the person's own restore showing the expired wording. Runner up: let the restore end the hold; rejected as too easy to destroy evidence.
- **Exports are Server Actions** that return the file text and fingerprint, so the normal admin gate runs, a prefetch cannot write an audit line, and you see the fingerprint on screen. Runner up: a POST route handler with a response header; rejected because redirects and not found behave badly there and the header is hidden from you (found by the cross check).
- **The fingerprint is over the file bytes and is not inside the file**, shown on screen and in the `export.made` line. Runner up: embed a hash inside the JSON; rejected because it cannot hash itself.
- **Request notes are left out of the request export**, since they hold internal remarks; the reference, authority, received day and summary go in.
- **Limits** of 100 holds and 50 notes per request and a 5 year ceiling on extensions, to bound the work and catch a year typed wrong.
- **No new library**: the JSON file and SHA 256 use Node's own `crypto`.
- **Audit lines keep ids only**, so request text and contact details never reach the log, which is kept for a year or more.
