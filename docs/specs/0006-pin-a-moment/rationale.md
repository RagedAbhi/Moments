# 0006. Rationale: New Moment

## Context

Spec 0002 already built the rules for creating a Moment: the Moment and Keepsake records, Companion checks, and the notification. Spec 0001 chose browser side shrinking and direct upload to private R2 storage. The first build of this feature added the sign route, the upload code and a Moment page, with a single scrolling form (title, year, story, place, photos with captions, a friends checklist). That form feels like paperwork. The engineer wants sharing a memory to feel like posting on Instagram: photos first, a few words, and tagging people by searching for them.

The forces: one developer; the audience is family on phones, often with large iPhone photos; the content is private; Vercel functions cannot take large request bodies; spec 0002 deliberately has no draft state and no editing in Release 1, so anything left out at share time cannot be added later; and spec 0005 made friend search exact on purpose, with no screen that lists people outside your Circle.

> ⚠️ Premise note: Tagging a person who has not accepted a request yet looks like a small extra on a search box, but it adds a second kind of tag, a new list on the Moment, and new rules every time a friend request is accepted, declined, cancelled or removed. It is the one part of this change with real risk. It stays because Moments cannot be edited in Release 1, so without it a person tagged after their request was accepted could never be added to the Moment they were meant to be in. The rules were kept as small as they can be: one list, no access until accepted, and the existing friend actions are reused.

## Options considered

### Option 1: One page, two steps, typed title, search with pending tags (chosen)

Step 1 picks photos. Step 2 is one screen with the preview, title, caption and three rows. Uploads still start on pick. Who was there is a search over your friends plus one exact username lookup, and a person who is not yet a friend can be sent a request and tagged as pending.

**Pros**:
- Feels like posting: one decision per screen, photos first.
- Keeps everything from the first build that works (token, sign route, upload queue, Moment page).
- No new search endpoint and no new way to discover usernames.
- Pending tags solve the "cannot edit later" problem.

**Cons**:
- Sending a request becomes a side effect of composing.
- Pending tags are one more state to keep correct.

### Option 2: Keep the form, restyle it

Keep one scrolling form, fix the wording and spacing, swap the checklist for a search box.

**Pros**:
- Least change and the least new code.

**Cons**:
- Does not answer the engineer's complaint: it is still a form.

### Option 3: Full wizard with several screens (photos, caption, people, date, review)

One screen per question, with drafts.

**Pros**:
- Most guided.

**Cons**:
- More taps for a quick memory, and drafts would reverse a settled decision in spec 0002 (no draft state).

### People search alternatives (decided with the engineer)

- **Friends only, no requests from this screen**: simplest and fully private, but a person met outside the Circle has to be added in Circle first, and cannot be added to the Moment after, since Moments cannot be edited.
- **Search everyone by prefix**: closest to Instagram, but anyone could list accounts by typing letters, which reverses spec 0005 AC-10.
- **Exact username only for everyone**: matches spec 0005, but makes friends type full usernames.
- **Chosen**: filter friends as you type, exact lookup for anyone else.

### Pending tag alternatives

- **No pre tag**: nothing new to keep correct, but the Moment can never include them.
- **Pending list on the Moment, resolved on accept (chosen)**.
- **Hold the whole Moment as a draft until they accept**: reverses spec 0002 and delays sharing with everyone else.

## Rationale

Option 1 fits the forces. Option 2 leaves the form feeling. Option 3 adds more screens than a quick memory needs and needs drafts, which the data model rules out. The people search reuses the exact, rate limited lookup from spec 0005, so privacy is unchanged: you can only find someone by already knowing their full username.

Smaller calls made here and why:
- **Title stays required and typed** (the engineer's choice over deriving it from the caption). It costs a little effort, but the Hearth and the Moment page always have a real title, and no rule has to guess one.
- **Caption is the story, and there is one per Moment.** Instagram has one caption per post. Reorder and remove stay, because they cost no data. Reorder was first by buttons, then changed to dragging on 2026-11-09 because buttons felt slow; dnd-kit was chosen over native browser drag (no touch support) and hand written pointer code (touch, scrolling and keyboard are easy to get wrong), and the keyboard way replaces the buttons so no one is locked out. Runner up: keep per photo captions in a small dialog.
- **The date starts as today in the person's own day.** The browser reads its own local year, month and day when the page opens and sends them as text. The server never works out "today", so no time zone is guessed. Runner up: the first photo's file date, which browsers report unreliably (iOS often gives the import day).
- **Search filters friends in the browser.** The friend list is already in the page (at most a few hundred people), so typing costs no request. Friends need a `username` field added for this; a friend already knows it.
- **The request is sent right away** (the engineer's choice) so the existing action, limits and messages are reused and the pending chip is truthful. Cost: cancelling the Moment does not cancel the request, which the screen says.
- **Pending people sort on the server.** The browser sends one list of ids. The server decides who is a friend and who is pending, so a browser cannot claim a state it does not have. A cancelled or declined request before Share is named back to the person.
- **Accept moves pending to Companion in one update, safe to run twice.** A second pass right after saving closes the race where the accept lands between sorting and saving.
- **Only the author sees who is waiting to join** (the engineer's choice over showing every Companion). The cost is that another Companion can be surprised by a late joiner. The person who shares the Moment decides who is in it.
- **Tag rules live in their own file, `tags.ts`,** called from every path that changes a friendship, because `moments.ts` already imports `friends.ts` and a call back would be a cycle. A failed tag move is logged and swallowed, since the friendship is already saved, and a repair pass on read catches it.
- **Resolve one Moment at a time, and check the friendship first.** A bulk update cannot say which Moments it moved, so notices could double, and a blind resolve after saving would give access without an accept.
- **The invitee is told "also tagged you in a Moment" on the request**, with no title or photo. They can decide to accept knowing something waits, and a decline never shows them the Moment. Runner up: show nothing until after accepting.
- **`/new` replaces `/pin`** because the app has not shipped, and the strangler plan removes the old route in the same change so old and new never coexist.
- **Data layer names stay** (`pinMoment`, `reserveMomentId`). Renaming them would touch every test for no gain; only what people see changes.
- **Reservation token, direct upload, sign route and the repeat share rule are unchanged**, since nothing in this redesign weakens the reasons for them: Vercel body limits, no writing under ids nobody was given, and a safe retry after a lost reply.
