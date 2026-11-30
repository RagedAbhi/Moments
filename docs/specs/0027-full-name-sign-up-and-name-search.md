# 0027. Full name at sign up, a generated username, and search by any part of a name

**Date**: 2026-11-30
**Status**: Accepted

## Summary

Sign up asks for a Full name and a Display name. Nobody types a username any more: the app makes one from the full name (for example `abhilash_khadanga`, with a number added if it is taken). Because people no longer choose their username, they can sign in with their email or their username, and they are told their username on the Verify your email screen and on their profile. People search finds someone when every word you type appears anywhere in their username, display name or full name. The username is fixed once made, and the full name is only used to be found, never shown to others. This changes the sign up fields of specs 0003 and 0017 and the username only search of spec 0016. Part of it is already built (the full name field, the generated username, the search); the rest is listed in the build plan.

## Context

Spec 0003 and 0017 made a person pick a username (3 to 24 letters, numbers and underscores) and a display name at sign up. Choosing a unique username is the step where people stall, and it asks for something they do not think of as a name. Search (spec 0016) matched only the username, so a person known as "Abhilash Khadanga" could not be found by typing "khad" unless their username happened to contain it.

The data layer keeps usernames lowercase, unique through a partial unique index, and uses them for sign in, throttling keys, @mentions and invite landing. A confirmed email is unique among confirmed addresses only (spec 0017), so an unconfirmed address can sit on more than one account. Older accounts exist with a chosen username and no full name. The app is small and private (family and close friends), searched by signed in people only, and runs on MongoDB Atlas with Mongoose.

## Requirements

**User stories**:
- As a new person, I want to give my name once and not invent a username, so that sign up is quick.
- As a person looking for a friend, I want to type any part of their name and find them, so that I do not need their exact username.
- As a returning person, I want to sign in with my email, so that I do not have to remember a username I never chose.

**Acceptance criteria**:
- **AC-1**: Sign up shows Full name, Display name, Email and Password, and no username field. The full name is required, 1 to 60 characters after trimming, with no control characters.
- **AC-2**: The username is made from the full name: accents dropped, lowercase, every run of characters other than a to z and 0 to 9 becomes one underscore, trimmed of leading and trailing underscores, cut to 24 characters. The result always passes the existing username rule (3 to 24 of a to z, 0 to 9, underscore).
- **AC-3**: When the made username is taken (by any account, including deleted ones, which keep their username until purged), or is on the reserved list, a number is added (`name2`, `name3`, up to `name5`, then a random four digit number), and the result stays within 24 characters. Up to 12 tries are made. If all fail, `createUser` throws `USERNAME_UNAVAILABLE` and sign up says "We could not make a username from that name. Try a slightly different full name." and creates nothing. `USERNAME_TAKEN` stays for the paths that still pass a chosen username.
- **AC-4**: A full name that gives fewer than 3 usable characters (for example only symbols or only letters outside a to z) falls back to the display name, and if that is also unusable, to `member`, so a valid username is still made. The old `_user` padding is removed.
- **AC-4a**: The sign up form says under Full name: "Your username is made from it." The username reveals the full name to anyone who sees it (search, mentions, invites). This is accepted, and it is why the full name needs no other protection.
- **AC-5**: The username is never changed after sign up. Edit profile has no username field.
- **AC-6**: The Verify your email screen shown after sign up, and the person's own profile, show "Your username is @name". The pending screen reads the username from the pending user's row, so a reload keeps it, and it also says "Until you confirm, sign in with your username."
- **AC-7**: Sign in takes one box, "Email or username". One leading @ is stripped first. If the rest passes `isValidEmail` it is matched against the CONFIRMED email of an active account; otherwise it is matched against the username. A wrong answer is the same plain refusal as a wrong password and takes a similar time (a dummy hash when nothing matches). Failures are throttled on the matched account's username, or on the typed text when nothing matched, so an email and a username share one guess budget.
- **AC-8**: Signing in by email never matches a pending account (email not confirmed). A pending person signs in by username, as the pending panel already offers.
- **AC-9**: Edit profile lets a person add or change their full name (1 to 60 characters, same rule as sign up). Once set it cannot be cleared. It is prefilled from the person's own row only. A save counts once toward the display name limit (10 per window), even when both names change. Changing it does not change the username.
- **AC-10**: Search finds a person when every word typed (up to 5 words, 40 characters each) appears, ignoring case, anywhere in their username, display name or full name. "khad" and "abhi kha" both find "Abhilash Khadanga". Words under 2 characters are dropped. Accents must match for now ("jose" does not find "José").
- **AC-11**: Search results are ranked: a person whose name or name part starts with a typed word comes before one where the word is only inside a name. At most 8 people are returned, and the viewer is never in the list.
- **AC-12**: Search never returns a pending account or a deleted account, and never shows the full name. Each result shows the display name and the @username, as before.
- **AC-13**: People who signed up before this change (no full name) are found by username and display name, and can add a full name in Edit profile.
- **AC-14**: Typed search words are escaped before they reach the database pattern, so no typed character can change the pattern or cause an error.

## Options considered

### Option 1: Keep the username field, add a full name beside it

People still pick a username, and the full name is only extra data for search. Smallest change to sign in.
**Pros**: Nothing to teach people about usernames. No sign in change.
**Cons**: The stalling step stays. One more field on a short form.

### Option 2: Generate the username from the full name, sign in by email or username

The chosen option. People give a name, the app makes the handle.
**Pros**: Fewer fields to decide. Email is the thing people remember.
**Cons**: Two sign in paths to test. A generated number suffix can look odd, and it cannot be edited.

### Option 3: Generate the username and sign in by email only

Removes the username from sign in completely.
**Pros**: One sign in path, no username to learn.
**Cons**: Older accounts with no email could no longer sign in, and pending people could not use the pending panel.

## Decision

**Chosen option**: Option 2: Generate the username from the full name, sign in by email or username.

Add an optional `fullName` to the user, generate a unique username from it at sign up, accept email or username at sign in (confirmed emails only), and match every typed word against username, display name and full name in people search.

## Rationale

The app has one real friction (making up a username) and one real gap (search that only knew usernames). A generated, fixed username removes the first with the smallest rule change, because every place that uses a username (mentions, invites, throttling keys, the unique index) keeps working unchanged. Making sign in accept an email answers the obvious cost of that choice: a person will not remember a name they did not pick. Only confirmed emails are matched because the unique index covers confirmed addresses only, so an unconfirmed address could sit on two accounts and a match would be ambiguous or let one person capture another's typed address.

Search keeps the pattern scan over users. At family scale a pattern over three fields with a cap of 100 rows is fast, there is no index to keep in sync, and a text index would match whole words only, which defeats "khad". The full name is searchable but not shown, so the display name stays a nickname people can choose; the cost is that a search can reveal who owns a full name without showing it, which is acceptable because only signed in people can search and every search counts toward the existing limit.

## Feature design

**Data model sketch** (one change):
| Entity | Field | Type | Rule |
|---|---|---|---|
| User | `fullName` | string, optional | trimmed, 1 to 60 characters, no control characters, no unique index, no new index |
| User | `username` | unchanged | lowercase, a to z, 0 to 9, underscore, 3 to 24, unique among live accounts |

Accounts made before this change have no `fullName` until the person adds one.

**State transitions**: none.

**API surface** (Server Actions and one route, no new endpoints):
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `signUp` action | POST | fullName, displayName, email, password, invite? | sentTo, or a pending panel with the made username | none, per IP signup limit | field errors, username could not be made, email taken |
| `signIn` action | POST | identifier (email or username), password, next? | session and redirect, or pending panel | none, throttled | wrong credentials, throttled |
| `updateProfile` action | POST | displayName, fullName | saved names | session | invalid name, throttled |
| `/api/people/search` | GET | q (up to 100 characters) | up to 8 people: id, displayName, username, status | session | 401, 429 |

**Value sourcing**:
| Action | Value produced or displayed | Source |
|---|---|---|
| Sign up | the username | derived from `fullName`, else `displayName`, else `member` (AC-2 to AC-4) |
| Sign up | the username on the Verify your email screen | returned by `createUser` (`CreatedUser.username`); on a reload, the pending user's `username` row |
| Sign up | the username on the pending panel after a send failure | `CreatedUser.username` |
| Sign in | which account matches an email | `User.email` where `emailVerifiedAt` is a date and no `pendingUntil`, lowercased and trimmed |
| Sign in | the throttle key | the identifier, lowercased and trimmed, through the existing `userKey` |
| Profile | "Your username is @name" | the signed in user's `username` column |
| Search | the rank of a person | derived from where each typed word sits in username, display name and full name (AC-11) |

**Key invariants**:
- `username` is unique, deleted accounts keep theirs until purged, so restore never clashes, and it never changes. A generated username is always valid under the existing rule.
- A reserved name (admin, administrator, support, moments, root, system, help, staff, moderator, owner, official, team) is never generated as is; a number is added. The set `RESERVED_USERNAMES` lives in `rules.ts`, is matched exactly, and applies to generated names only.
- An invalid full name throws `INVALID_FULL_NAME` (wording `fullNameInvalid`), not the display name code.
- `fullName` is never returned by any lookup of other people.
- Every lookup of other people keeps `NOT_PENDING` and `NOT_DELETED` (the data layer walk test).

**Security model**: Search is for signed in people only and counts toward `THROTTLE.searchesMax`. Sign in by email shares the existing sign in limit and answers a wrong email, a wrong username and a wrong password the same way. Nothing logs the full name, the email typed at sign in, or any search text.

**Configuration required**: none.

**Callers that still pass a chosen username** (keep working, list so the sweep is not missed): the admin path, the invite tests and older tests. Screens and copy that say "the username you chose" (the pending panel, Settings, `findUserByUsername` messages) are swept in the build plan.

**Critical test scenarios**:
- Happy path: sign up as "Abhilash Khadanga" and get `abhilash_khadanga`, verifies **AC-1**, **AC-2**
- A second "Abhilash Khadanga" gets `abhilash_khadanga2`, and a person named "Admin" gets `admin2`, verifies **AC-3**
- A name of only symbols falls back to the display name, then `member`, verifies **AC-4**
- Sign in with a confirmed email works; with a pending account's email it does not match, verifies **AC-7**, **AC-8**
- Searching "khad", "abhi kha" and "kha abhi" finds the same person, and a pending or deleted person never appears, verifies **AC-10**, **AC-12**
- A search with regex characters such as `(` or `.*` returns normally, verifies **AC-14**
- An older account with no full name is found by display name, and Edit profile can add one, verifies **AC-9**, **AC-13**

## Build plan

Build approach: Skateboard. Items 1 to 3 were built first (2026-11-30), items 4 to 8 after the cross check (2026-11-30). Every item is marked [built].

1. [built] Add optional `fullName` to the user model; add `username.ts` helpers (full name check, username base, numbered candidates); `createUser` makes the username and retries on a clash. Built. Satisfies **AC-1**, **AC-2**, **AC-3**
2. [built] Sign up form and action ask for Full name and Display name, post no username, and use the made username for the pending panel. Built. Satisfies **AC-1**
3. [built] People search matches every word across username, display name and full name, ranked, escaped, with pending and deleted accounts excluded. Built. Satisfies **AC-10**, **AC-11**, **AC-12**, **AC-14**
4. [built] `RESERVED_USERNAMES` in `rules.ts`, the display name then `member` fallback (drop `_user`), clashes with deleted accounts, and the new `USERNAME_UNAVAILABLE` and `INVALID_FULL_NAME` codes with their wording, with tests. Satisfies **AC-3**, **AC-4**
5. [built] Sign in accepts email or username: rename the `username` input of `checkCredentials` and its callers to `identifier`, strip one leading @, look up a confirmed email only when the rest is a valid email, throttle on the matched account's username, and change the label to "Email or username". Satisfies **AC-7**, **AC-8**
6. [built] Show "Your username is @name" and the sign in by username note on the Verify your email screen, the full name hint on the sign up form, and the username on the profile page; sweep wording that assumes a chosen username. Satisfies **AC-4a**, **AC-6**
7. [built] Edit profile gets a Full name field (no clearing, prefilled, one save counts once) that shares the display name limit; the username stays fixed. Satisfies **AC-5**, **AC-9**, **AC-13**
8. [built] Tests for items 4 to 7, a search test over the three fields, and the walk test still passing. Satisfies **AC-3** to **AC-14**

## Consequences

**Positive**:
- Sign up has no username step. Search finds people by any part of a name.
- Mentions, invites, the unique index and throttling keys are untouched because the username keeps its shape.

**Negative / tradeoffs**:
- A generated username can end in a number, and nobody can edit it.
- Two sign in paths to test and protect from guessing.
- A search can reveal who owns a full name (it finds them) without showing the name.
- The pattern scan will need a better search (a derived lowercase, accent free field with an index) past a few thousand people. The cap of 100 rows applies before ranking, which is fine at family scale.
- The username shows the full name to anyone who sees it.

**Neutral**:
- No migration. Older accounts keep working and add a full name when they choose.
- Specs 0003, 0016 and 0017 still describe the old username field and need a short amended note.

## Follow-up

- [ ] Add a short "amended by 0027" note to specs 0003, 0016 and 0017
- [ ] Update `src/lib/data/AGENTS.md` (the `searchPeople` line and the new `username.ts`) once the build is done, through `/sync`
- [ ] Revisit search speed when the number of people passes a few thousand
