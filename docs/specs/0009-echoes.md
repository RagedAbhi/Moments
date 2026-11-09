# 0009. Echoes: add your side of a Moment, with mentions

**Date**: 2026-11-09
**Status**: In Progress

## Summary

A person who was there can open a Moment and add an Echo under it: their own words, plus a mention of friends who were not tagged. Mentioned friends can then read the whole Moment, and find it in a "You were mentioned in" section at the top of the Hearth. The Echo's author can delete their own Echo, and the Moment's author can remove any Echo on their Moment. This build is words and mentions only; photos on Echoes come in a later release. Most of the data layer already exists from spec 0002, so this spec adds the screens, two Server Actions and a few small rules.

## Context

Spec 0002 built the Echo collection, `addEcho`, `deleteEcho`, mention based access and the "Mentioned in" list, all tested but with no screen in front of them. A Moment page today shows the story, photos and who was there. Nobody can add to it, and a mentioned person has no way to find a Moment they can read.

Facts that shape the design:
- A mention gives read access to the whole Moment (photos and every Echo). It is read from the Echoes, never stored on the Moment, so deleting the Echo removes the access.
- The data layer already requires every mention to be an accepted friend of both the Echo author and the Moment author.
- Notifications are created by `addEcho` already, but the inbox screen is feature 11 and is not built. Until then the mentioned person needs another way to find the Moment.
- Photos on Echoes need the upload route and its reservation token to understand an Echo id. That is real extra work, and the engineer chose to ship words first.
- The Moment page is a server rendered page inside a Suspense boundary, so a refresh after a change re-reads everything with the access check.
- Two rules in spec 0002 change here: only the Echo's author could delete it (AC-10), and a former friend who was a Companion could keep adding Echoes (the open follow up on unfriending).

## Requirements

**User stories**:
- As a Companion, I want to add my own Echo under a Moment, so that the story has my side too.
- As a Companion, I want to mention friends who were not tagged, so that they can read the Moment and add to the memory.
- As a mentioned friend, I want to find the Moment I was mentioned in without a notification, so that I do not miss it.
- As the Moment's author, I want to remove an Echo I do not want under my Moment, so that I stay in control of it.
- As the author of an Echo, I want to delete my own Echo, so that a mistake does not live forever.

**Acceptance criteria** (the contract, each independently checkable):
- **AC-1**: `/moments/[id]` shows an "Echoes" section under "Who was there" for anyone who can read the Moment. The heading carries the count ("Echoes (3)"). Echoes are listed oldest first. Each shows the author's avatar and name ("You" for the viewer), the date and time it was written in the viewer's own timezone, the words with line breaks kept (plain text, no links or formatting), and "Mentioned: Ana, Ben" when it mentions anyone. With none, it says "No Echoes yet."
- **AC-2**: A person who may add an Echo (AC-3) sees an "Add your Echo" box at the bottom of the Echoes section: several lines, up to 2000 characters, with a remaining count. Share is disabled with a line saying why until there are words. Over the limit shows a message and blocks Share, and nothing is cut silently.
- **AC-3**: A person may add an Echo only when all of these hold: they are a Companion of the Moment, they are the Moment's author or an accepted friend of the Moment's author, and the Moment has fewer than 100 Echoes (AC-12). Anyone else sees no box. A Companion who is no longer a friend of the author sees the line "You can read this Moment, but you can only add Echoes while you are friends with <author name>." A request to add by anyone who may not is refused (a stranger gets the same "not found" as for a missing Moment).
- **AC-4**: Share adds exactly one Echo. A double tap, or a retry after a lost reply, finds the Echo already saved under that id by this person and succeeds without a second one, even when the Moment is at its cap or the person is at their rate limit (the lookup comes first). If the id is already used by an Echo with different words (the page came back from the back button), Share says "That Echo was already added. Reload the page to write another." After a share the Echo appears at the bottom of the list, the box is cleared and keeps working with a fresh id, and a short message says "Echo added". Share shows that it is working while it waits.
- **AC-5**: Under the box, a "Mention someone" row has a search box. Typing filters, at once and not case sensitive (a leading `@` is ignored), the people you may mention: accepted friends of both you and the Moment's author, who are not already Companions of the Moment, and not you. Choosing one adds a removable chip. At most 10 people; at 10 the results are disabled with "An Echo can mention up to 10 people." A person is never listed twice. There is no username lookup and no friend request here. When nobody can be mentioned, the row says "There is no one to mention yet. You can mention friends you share with <author name> who are not in this Moment."
- **AC-6**: Once at least one person is mentioned, a plain line under the chips says "Mentioned people can read this whole Moment, including its photos and Echoes."
- **AC-7**: On Share, the server checks every mention (accepted friend of you and of the Moment's author, not you, no duplicates, at most 10). The picker hides people who are already Companions, but the server does not refuse them: a Companion who is also mentioned gets only the mention notification (spec 0002 AC-12). If any mention is no longer valid, nothing is saved, and the people are named so their chips can be marked with the line "You can no longer mention <name>." The rest of the Echo stays in the box.
- **AC-8**: A mentioned person who is not a Companion opens the Moment and sees the title, date, place, story, photos, who was there and all Echoes. They see no Echo box and no Delete or Remove button. A line says "You can read this Moment because Ana mentioned you in an Echo." (names of the people whose Echoes mention them, up to three, then "and others"). Anyone else, or a missing id, gets the same "not found" page.
- **AC-9**: The Hearth shows a "You were mentioned in" section above the Moments, only when there is at least one. It uses the same Moment cards, newest mention first, up to 20 Echoes at a time with "Show more". A Moment appears once however many Echoes mention you (repeats across pages are dropped), and a Moment you are already a Companion of is left out of this section, so a page can show fewer than 20 cards. Each card opens the Moment. When the Echo that mentioned someone is deleted, the Moment leaves their list and they lose access (unless another Echo still mentions them). The Hearth's "empty" invitation shows only when there are no Moments and no mentions.
- **AC-10**: The author of an Echo sees "Delete" on it, and the Moment's author sees "Remove" on every Echo on their Moment (and "Delete" on their own). Nobody else sees a button. Pressing it asks first ("Delete this Echo?" for your own, "Remove Ana's Echo from this Moment?" for someone else's, both saying it cannot be undone). Confirming deletes the Echo and its notifications, and the people it mentioned lose access unless another Echo mentions them. The Echo's author is not told when the Moment's author removes it. A delete request by anyone else is refused as "not found".
- **AC-11**: Every added Echo creates the notifications already defined in spec 0002 AC-12 (everyone on the Moment plus everyone mentioned, minus the author, one each, a mention winning over a new Echo). Checked, not rebuilt. The inbox screen is feature 11.
- **AC-12**: A Moment holds about 100 Echoes at most. When it already has 100 or more, the box is replaced by "This Moment has 100 Echoes, the most it can hold." and the server refuses another. The count is checked before the insert, so people sharing at the very same instant can pass 100 by a few (at most the number of Companions, 30). "Echoes (N)" shows the real number.
- **AC-13**: One person can add at most 20 Echoes in 15 minutes. Past that the message is "You have added a lot of Echoes. Please try again in about 15 minutes." and nothing is saved.
- **AC-14**: When the Moment's author and a Companion stop being friends (either one unfriends the other), that Companion can still open the Moment and read everything, and their earlier Echoes stay, but they cannot add new Echoes (AC-3). If they become friends again, they can add again.
- **AC-15**: Leaving with unsent words or a chosen mention (closing the tab, reloading) asks first. A successful share does not ask.
- **AC-16**: If the session ends while the page is open, Share shows a banner with a sign in link that opens in a new tab. The words and mentions stay on the page, and once the same person signs in in that tab, Share works without reloading.
- **AC-17**: The Echoes section, the box, the mention row and the Hearth section work at 360, 768 and 1280 pixels wide with no sideways scrolling. Every control is at least 44 pixels tall, every control can be reached and used with a keyboard, and every state (sending, error, limit, removed) is said in words, not color alone.

## Options considered

### Option 1: Inline box on the Moment page, words and mentions first, photos later

A box at the bottom of the Echoes list. Mentions with a friends only search. The Hearth gets a "You were mentioned in" section so mentioned people find their Moment before the inbox exists. Photos wait.

**Pros**:
- The person sees the story while writing, with no extra page.
- Smallest build that meets the scope's done line (photos were optional there).
- Reuses the data layer, the People picker and the Hearth cards.

**Cons**:
- Echoes without photos feel thinner than the vision ("photos, words, forgotten details").
- The Hearth gets a second list, which a later inbox will partly duplicate.

### Option 2: Separate page or bottom sheet with photos from day one

A roomy Echo page like New Moment, with up to 5 photos.

**Pros**:
- Closest to the full vision.

**Cons**:
- Needs the sign route and reservation token to carry an Echo id, plus tiles, preview and the leave guard again. Much larger, for a first release of the idea.
- One more screen and a trip back to the Moment.

### Option 3: Words only and no Hearth section, wait for Notifications

**Pros**:
- Least code.

**Cons**:
- A mentioned person could not find the Moment at all until feature 11 ships.

## Decision

**Chosen option**: Option 1: Inline box on the Moment page, words and mentions first, photos later

Build the Echoes section and box on the Moment page, two Server Actions (add, delete), the mention picker and a "You were mentioned in" section on the Hearth, and change four rules in the data layer: who may add, who may delete, a cap per Moment, and a rate limit.

**Implementation skills**: `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`)

## Rationale

The scope's done line asks for text with optional Keepsakes, so a words only Echo meets it, and the engineer chose to keep photos for a later release. The inline box matches how people read a Moment: they see the story and the other Echoes while they write. Because Notifications is a later feature, the mention only helps if the person can find the Moment, so the Hearth section is part of this build and not a nice to have. The Moment author removing Echoes and the unfriending rule are engineer decisions that tighten control for the person who owns the memory; both are small changes in the data layer, not a new model.

## Feature design

**Data model sketch**: no new collection, field or index. Existing `echoes` fields are used as they are. Counting a Moment's Echoes uses the `{momentId, createdAt, _id}` index. The mention picker list uses the friendships index (spec 0002 AC-16).

**Rules changed in spec 0002** (this spec amends them; `/sync` should reconcile the text there):
- **AC-6**: adding an Echo also needs the writer to be the Moment's author or an accepted friend of the Moment's author, and the Moment to hold fewer than 100 Echoes. A mention may still be a Companion (only the picker hides them), so the existing "mention wins" notification test keeps passing.
- **AC-10**: the Moment's author may delete any Echo on their Moment, not only their own.
- The unfriending follow up is settled: a former friend who was a Companion keeps read access, loses the right to add Echoes.

**State transitions**: none. An Echo exists or it does not (no draft, no edit in this release).

**Data layer changes** (`src/lib/data/`):

| Function | Change |
|---|---|
| `echoAccess(viewerId, momentId)` (new) | Returns `"can_add"`, `"not_friend_of_author"`, `"full"` or `"reader_only"` for a viewer who can read the Moment. It reads the Moment, its Echo count and the friendship with the author. A viewer who cannot read it gets `NOT_FOUND`. |
| `reserveEchoId` | Calls the same checks as `addEcho` for who may add, and refuses at the cap. |
| `addEcho` | Adds the "author or friend of author" check (`CANNOT_ADD_ECHO`), the 100 Echo cap (`ECHO_LIMIT`, counted before the insert) and the rate limit (`consumeRate`, key `echo:<userId>`, `THROTTLE.echoesMax = 20`, used up just before the insert, so a refused or repeated share does not spend it). A duplicate Echo id throws the new `ECHO_EXISTS` (empty or too long text stays `INVALID_ECHO`). Mentions keep today's rules. |
| `findOwnEcho(viewerId, momentId, echoId)` (new) | Returns the Echo (`EchoView`) when this person already saved an Echo under this id on this Moment, otherwise `null`. Matches id, author and Moment together. |
| `deleteEcho` | Looks up the Echo, then its Moment. Allows the Echo's author, or the author of the Moment the Echo is on. Everyone else gets `NOT_FOUND`. Same cascade as now. |
| `classifyMentions(viewerId, momentId, ids)` (new, like `classifyTaggable`) | Returns `{ valid, invalid }` ids using the same mention rules as `addEcho`, so the action can name the people who failed. `addEcho` still enforces the rules itself. |
| `listMentionable(viewerId, momentId)` (new) | The people the viewer may mention: `listFriends(viewer)` intersected with the Moment author's accepted friends, minus Companions, minus the viewer, sorted by display name. Returns `{ id, displayName, username }`. |
| `LIMITS` / `THROTTLE` | `LIMITS.echoesPerMomentMax = 100`, `THROTTLE.echoesMax = 20`. |
| Error codes | New `ECHO_LIMIT`, `CANNOT_ADD_ECHO` and `ECHO_EXISTS`. Where each applies: `NOT_FOUND` for someone who cannot read the Moment; `NOT_COMPANION` for a mentioned reader who is not a Companion (today's behavior); `CANNOT_ADD_ECHO` for a Companion who is not the author or a friend of the author. |

**Server Actions** (`src/app/actions/echoes.ts`, the viewer always from the session):

| Action | Inputs | Result | Auth | Key errors |
|---|---|---|---|---|
| `addEchoAction` | `momentId`, `id` (the reserved Echo id), `text`, `mentionIds[]` | `{status:"ok", nextId}`, or `{status:"error", message, fields?, badPeople?}`, or `{status:"signed_out"}` | signed in, may add (AC-3) | text empty or too long, mention no longer valid (names them), cap reached, throttled, not allowed to add, id already used by different words |
| `deleteEchoAction` | `momentId`, `echoId` | `{status:"ok"}` or `{status:"error", message}`, or `{status:"signed_out"}` | the Echo's author or the Moment's author | not found. The action checks that `momentId` is the Echo's Moment. |
| `loadMoreMentionedAction` | `cursor` | `{status:"ok", moments, nextCursor}` or `{status:"error", message}` | signed in | a bad cursor answers the error, never a throw |

Order inside `addEchoAction`: signed in, parse (text trimmed first, then counted against 2000 the same way in the browser and on the server), look for an Echo already saved under this id by this person (`findOwnEcho`; same words returns ok, different words returns the "already added" message), then `classifyMentions`, then `addEcho` (which checks access, the cap and spends the rate allowance), then `reserveEchoId` for `nextId`. Both actions answer a signed out person with data (`signed_out`) and never redirect, like the New Moment action. After success `revalidatePath` refreshes the Moment and the Hearth.

**Messages** (all added to `src/lib/messages.ts`, none shown raw from an error): Share disabled with no words ("Write something to share your Echo."), over the limit ("Use 2000 characters or fewer."), not allowed to add (the former friend line), full (the 100 Echo line), throttled (AC-13), mention no longer valid ("You can no longer mention <name>."), already added (AC-4), "Echo added", failed delete ("We could not delete that Echo. Please try again."), and "Echo deleted" after a delete.

**Screens**
- **Moment page** (`/moments/[id]`): after "Who was there", an `EchoesSection`. The server page calls `echoAccess` and `listMentionable` (only when the access is `"can_add"`), reserves an Echo id with `reserveEchoId` (only when `"can_add"`), and passes them down. The Echo list comes from `getMoment` (it already returns Echoes with authors and mentions). `EchoList` renders each Echo. `EchoBox` is a client component with the textarea, count, `MentionPicker`, the notice line (AC-6), Share and the banners (AC-16). It keeps the id it first received in its own state and takes the next one from `addEchoAction`'s `nextId` after a success, so a refresh after a delete, or a different Echo id in the page props, never wipes an unsent draft. Delete and Remove use the existing `Dialog` with a confirm.
- **Display details**: the avatar shows initials from the display name (`Avatar` already does this). "Mentioned:" says "You" for the viewer. Dates and times read like "9 Nov 2026, 6:30 pm" in the viewer's timezone: use `LocalDate` if it can show a time, otherwise add a small `LocalDateTime` next to it that formats in the browser after load. The leave guard (AC-15) covers closing and reloading the tab only, as New Moment's does; links inside the app are not guarded.
- **`MentionPicker`**: the New Moment `PeoplePicker` driven with the lookup, request and pending parts switched off, the fixed "you" chip removed and the cap set to 10. If switching those parts off needs more than props, extract the shared filter and chip list into one small component instead of copying.
- **Reader line** (AC-8) and **former friend line** (AC-3) are plain text under the section heading, in place of the box.
- **Hearth** (`/`): a `MentionedIn` section above the Moments, rendered by the existing Hearth list component with a different loader. The first page is read on the server with `listMentionedIn`; Moments whose id is in the viewer's own Hearth list (a Companion of) are filtered out, and the list drops a Moment id it has already shown. "Show more" calls `loadMoreMentionedAction` and applies the same two rules.

**Value sourcing**

| Action or screen | Value produced / displayed | Source |
|---|---|---|
| Echo list | author name, avatar | `EchoView.author` from `getMoment` (users `displayName`) |
| Echo list | "You" label | Echo author id equals the session user id |
| Echo list | date and time | the Echo's `createdAt` column, formatted in the browser in the viewer's own timezone with the existing `LocalDate` component. The server never works out a day. |
| Echo list | "Mentioned: …" | `EchoView.mentions` |
| Echo list | "Echoes (N)" | length of `moment.echoes` (at most 100) |
| Section | which of box, former friend line, full line, nothing | `echoAccess(viewer, moment)` |
| Section | Delete or Remove button | viewer id equals the Echo's author id, or equals the Moment's `authorId` |
| Box | first Echo id | `reserveEchoId` run when the server page renders, passed to the client once |
| Box | next Echo id after a share | `nextId` returned by `addEchoAction` (a fresh `reserveEchoId`) |
| Box | remaining characters | text length against `LIMITS.echoTextMax` (2000) |
| Mention row | people to choose from | `listMentionable(viewer, moment)` |
| Mention row | cap and notice text | `LIMITS.mentionsMax` (10) and the fixed line in AC-6 |
| Reader line | whose Echoes mentioned the viewer | Echoes in `moment.echoes` whose `mentions` include the viewer, distinct author names, first three |
| Former friend line | author name | `moment.companions` entry whose id equals `moment.authorId` |
| Hearth section | the Moments and the next cursor | `listMentionedIn(viewer, cursor)` |
| Delete confirm text | the other person's name | `EchoView.author.displayName` |
| Rate limit | window and count | `THROTTLE.windowMs` (15 minutes), `THROTTLE.echoesMax` (20) |

**Key invariants**:
- An Echo author is a Companion of its Moment, and the Moment's author or an accepted friend of that author at the time of writing.
- A Moment is not given a new Echo once it holds 100 or more (checked before the insert; writers racing at the edge can pass the limit by up to the number of Companions, which is accepted).
- Every mention is an accepted friend of both authors at the time of writing, is not the Echo author, and appears once. The picker also hides Companions, but that is a screen rule, not a data rule.
- Removing an Echo removes its notifications and any read access it alone gave.
- A repeat share with the same Echo id never makes a second Echo.

**Security model**: reading a Moment and its Echoes needs being a Companion or being mentioned (spec 0002 AC-7); everyone else gets "not found". Adding needs AC-3. Deleting needs being the Echo's author or the Moment's author. The viewer is always the session user. No personal data is logged. This is private family content, with no regulated data. A removed Echo leaves no notification to the author, so removal reveals nothing beyond the missing Echo.

**Configuration required**: none. No new environment variables.

**Critical test scenarios**
- Happy path: a Companion adds an Echo mentioning a friend of both who is not a Companion, the friend opens the Moment and sees it, and finds it on the Hearth, verifies **AC-1**, **AC-5**, **AC-8**, **AC-9**, **AC-11**.
- Idempotent share: the same Echo id sent twice makes one Echo, verifies **AC-4**.
- Failure: a mention who stopped being a friend before Share is refused with the person named and nothing is saved, verifies **AC-7**.
- Failure: with 100 Echoes the next one is refused, and the 21st Echo in 15 minutes is refused. A repeat share of an already saved Echo still succeeds at both limits, verifies **AC-4**, **AC-12**, **AC-13**.
- Repeat id: the same id with different words gives the "already added" message and saves nothing, verifies **AC-4**.
- Hearth: a Moment mentioned twice shows once, and a Moment where the viewer is a Companion is left out, verifies **AC-9**.
- Auth: a mentioned reader tries to add (refused), a stranger tries to add or delete (not found), a Companion who was unfriended by the author tries to add (refused) but can still read, verifies **AC-3**, **AC-8**, **AC-14**.
- Delete: the Echo's author and the Moment's author can delete, a different Companion cannot, and the only mention for a person is removed with the Echo so they lose access, verifies **AC-9**, **AC-10**.
- UI: the box disables Share with an empty text and says why; the mention notice shows only with a chip; the leave guard asks only with unsent content, verifies **AC-2**, **AC-6**, **AC-15**.

## Build plan

Approach: **Skateboard** (project default). Slice 1 is a usable whole without mentions: the rules and the add and delete actions, then the Echoes section with the box. Mentions, the Hearth section and the removal rules follow, then polish.

1. [x] Data rules: `LIMITS.echoesPerMomentMax`, `THROTTLE.echoesMax`, the new error codes (`ECHO_LIMIT`, `CANNOT_ADD_ECHO`, `ECHO_EXISTS`), `echoAccess`, the extra checks in `reserveEchoId` and `addEcho` (author or friend of author, cap, rate limit), `findOwnEcho`, `classifyMentions`, with tests on in memory MongoDB, satisfies **AC-3**, **AC-7**, **AC-12**, **AC-13**, **AC-14**
2. [x] Data rule for removal: `deleteEcho` also allowed for the Moment's author, with tests, satisfies **AC-10**
3. [x] Actions: `addEchoAction` (parsing, the repeat share path first, `badPeople`, `nextId`, messages, `signed_out`) and `deleteEchoAction`, with the matching messages, satisfies **AC-4**, **AC-7**, **AC-10**, **AC-13**, **AC-16**
4. [x] Moment page: `EchoesSection`, `EchoList`, the empty state, the reader line, the former friend and full lines, and `EchoBox` with count, Share, the refresh and the "Echo added" message, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-8**, **AC-12**
5. [x] `listMentionable` and `MentionPicker` with the notice line and the cap, wired into the box, satisfies **AC-5**, **AC-6**, **AC-7**
6. [x] Delete and Remove on each Echo with the confirm dialog, satisfies **AC-10**
7. [x] Hearth: the "You were mentioned in" section above the Moments, `loadMoreMentionedAction`, and the empty state change, satisfies **AC-9**
8. [x] Leave guard and the signed out banner for the box, satisfies **AC-15**, **AC-16**
9. [ ] Tests for the criteria above (the Echo list, the box, the picker, the Hearth section, the actions), checks at 360, 768 and 1280, and a keyboard pass; check the notifications that `addEcho` creates, satisfies **AC-11**, **AC-17** and the rest

## Consequences

**Positive**:
- The people who were there can finally add to a Moment, and the Moment becomes a shared story.
- A mentioned friend can read the Moment and find it without waiting for the inbox.
- The Moment's author stays in control of what sits under their Moment.
- No new collection, index or environment variable; the risk to existing features is small.

**Negative / tradeoffs**:
- Echoes have no photos in this release, so the memory is thinner until the photo feature ships.
- The Moment's author can remove someone's words, and the person is not told. This is a real power over other people's content, and it is on purpose.
- A former friend can read a Moment forever but cannot add to it, which may feel one sided to them.
- The Hearth gets a second list that Notifications will partly overlap later.
- The 100 Echo cap can be passed by a few when several Companions share at the very same moment.
- No editing of an Echo in this release: a typo means delete and write again.

**Neutral**:
- Spec 0002 AC-6 and AC-10 are amended here and its text should be brought in line by `/sync`.
- The Echo id is reserved when the page renders and again after each share, so unused ids pile up harmlessly (no storage is touched, so nothing is orphaned).
- The existing test "gives a person who is both a Companion and mentioned only the mention" keeps passing, since the server does not refuse a Companion as a mention.

## Follow-up

- [ ] Enroll **Echo photos** as its own scope feature (up to 5 photos per Echo, the sign route and the reservation token carrying an Echo id, the tiles and the Echo viewer). The data layer already stores Echo Keepsakes and enforces the key shape.
- [ ] Run `/sync` after the build so spec 0002's AC-6 and AC-10 text, and the unfriending follow up there, match this spec.
- [ ] When Notifications (feature 11) is designed, decide whether the Hearth "You were mentioned in" section stays or the inbox takes over that job.
- [ ] Echo editing is out of this release. If wanted later, it needs a rule about notifications and mention access when the words change.
