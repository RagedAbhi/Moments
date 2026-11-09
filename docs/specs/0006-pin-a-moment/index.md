# 0006. New Moment: a photos first post flow, direct photo uploads and a Moment page

**Date**: 2026-11-09
**Status**: In Progress

## Summary

New Moment works like posting on Instagram, not like filling in a form. Step 1 is one big "Add photos" button (or "Write without photos"). Step 2 is one screen: a large preview of your photos, a required title, a caption, and three rows for who was there, the place and the date. The date starts as today in your own day. Who was there is a search box: your friends appear as you type, and anyone else is found by their exact username. A person who is not yet a friend can be sent a request from the same box and tagged right away as "pending", and they join the Moment when they accept. Photos still shrink in the browser and upload straight to private storage while you type. This spec replaces the form, the friends checklist and per photo captions from the first version of 0006, and keeps its upload, safety and Moment page rules.

## Requirements

**User stories**:
- As a person, I want to pick photos first and then add a few words, so that sharing a memory feels like posting, not paperwork.
- As a person, I want to share a Moment with only a title and a caption, so that I can capture it now with no photos.
- As a person, I want the date to start as today, so that I only change it for old memories.
- As a person, I want to find who was there by typing their name or username, so that I do not scroll a long list.
- As a person, I want to tag someone I have not yet added as a friend, so that they are part of the Moment as soon as they accept.
- As a Companion (a person who was there), I want to open a Moment and see its photos larger, so that I can enjoy the memory.
- As the author, I want to delete my Moment, so that a mistake does not live forever.

**Acceptance criteria** (the contract, each independently checkable; these replace the first numbering of 0006):
- **AC-1**: The center tab is named "New Moment" and opens `/new`. A signed out visitor is sent to sign in first. The old `/pin` address no longer exists and is simply a not found page, with no redirect. The tab stays highlighted on `/new`. The Hearth empty state has a "New Moment" button.
- **AC-2**: `/new` is one page with two steps. Step 1 shows a large "Add photos" button and a "Write without photos" link. Choosing photos moves to step 2 at once, and the photos start preparing and uploading. Step 2 has an "Add more" button, so no return to step 1 is needed and nothing is lost. Photos are optional: a Moment can be shared with none.
- **AC-3**: Step 2 shows a large preview of the selected photo (the first one by default) and a strip of small photos under it to choose from. For the selected photo there is a Remove button. Photos are reordered as in AC-25. Each photo's status (Preparing, Uploading 40%, Ready, Failed with a reason) is said in words. Up to 15 photos.
- **AC-4**: The title is required and typed by the person, up to 120 characters. Share is disabled with a line saying why until a title is entered. Nothing is cut silently; over the limit shows a message and blocks Share.
- **AC-5**: The caption is one box for the whole Moment, up to 5000 characters, with a remaining count, and is saved as the Moment's story. There are no per photo captions. Place is an optional single line, up to 120.
- **AC-6**: The date row shows the date as `9 November 2026`, starting as today in the person's own day, read from their device clock right after the page loads in the browser (never during the server render, which would use the server's day). Until then the row shows a short placeholder and Share waits. A page left open past midnight keeps the day it started with. The Today button in the dialog reads the clock again. Tapping it opens a dialog with the year, month and day fields from before (year 1850 to 2100, month optional, day only after a month, no day that does not exist). The date is saved as `YYYY`, `YYYY-MM` or `YYYY-MM-DD` and shown as `1998`, `June 1998` or `15 June 1998`. The server never works out "today".
- **AC-7**: The "Who was there" row has a search box. Typing filters your friends at once by display name or username (not case sensitive, a leading `@` is ignored). Choosing one adds a removable chip. You are always included and shown as a fixed chip. At most 30 people in total, counting you once and pending people. A person is never listed twice. At 30 the search results are disabled with the line "A Moment can have up to 30 people, including you." and no request can be sent for a 31st person.
- **AC-8**: When the typed text is a full valid username (3 to 24 letters, numbers or underscores) that matches no friend, the results show "Find @name". Pressing it runs one exact lookup (the existing rate limit of 30 lookups per 15 minutes applies). A match shows the display name and one of: "Send request and tag", "Request sent, tag until they accept" (a request you already sent), "Accept and tag" (they already asked you), "Add" (they are already a friend, for example accepted after this page loaded), "That is you". No match, or an invalid name, says "No one has that username." If sending or accepting is refused for rate limit, already friends or no such person, the existing Circle message is shown and no chip is added. A request that turns out to be accepted at once (they had asked you) gives a normal friend chip, not a pending one. After "Accept and tag" or "Add", the person is added to the picker's friend list in place. No list of people outside your Circle is ever shown.
- **AC-9**: "Send request and tag" sends the friend request right away with the existing Circle action and its limits (10 per 15 minutes), and adds the person as a chip marked "Pending". Under the row, a line says "Pending people join when they accept. The request stays even if you cancel this Moment."
- **AC-10**: When the Moment is shared, each tagged person is sorted on the server. An accepted friend becomes a Companion. A person you have a pending request to becomes a pending tag, saved on the Moment but with no access. Anyone else is refused with the people named so the chip can be marked. A non friend id sent directly is refused (spec 0002 AC-4).
- **AC-11**: When a pending person accepts the request, they become a Companion of every Moment of yours that tagged them, and they get a "tagged" notification for each. This also holds when the accept is a crossing (they send you a request while yours is pending). When the request is declined or cancelled, the pending tags are dropped with no notice, and if the person is asked again they start from nothing. Unfriending only clears any tag left over by a failure.
- **AC-12**: In Circle, an incoming request whose sender tagged you shows the line "also tagged you in a Moment" (one Moment) or "also tagged you in 3 Moments" (two or more), and nothing when there are none. It shows no title, photo or any content.
- **AC-13**: Photos are prepared in the browser (turned upright, longest side at most 2000 pixels, saved as JPEG, plus a small thumbnail) and uploaded straight to storage, at most 3 at a time, one prepared at a time.
- **AC-14**: A photo that cannot be read, is still over 5 MB after shrinking, or fails to upload shows its own plain message with Retry and Remove. An upload retries once by itself first. The other photos carry on.
- **AC-15**: Share is disabled while any photo is preparing, uploading or failed, with a line that says why. A failed photo must be retried or removed first.
- **AC-16**: An upload link is given only to a signed in person who holds a valid reservation token for that Moment id (bound to that person, expires after 6 hours). The link allows one `image/jpeg` file of the exact declared size (1 byte to 5 MB, thumbnail up to 512 KB) and lasts 10 minutes. One person can ask for at most 60 links in 15 minutes.
- **AC-17**: Sharing twice (double tap, or a retry after a lost reply) makes exactly one Moment. The second share finds it and opens it.
- **AC-18**: If the session ends while the page is open, Share shows a banner with a sign in link that opens in a new tab. The text and uploaded photos stay on the page, and Share works after signing in.
- **AC-19**: Leaving with unsaved content (any photo, title, caption, place, a changed date, or a tagged person) by closing the tab, reloading, or pressing Cancel asks first. A successful share does not ask.
- **AC-20**: `/moments/[id]` shows the title, date, place, caption, photo grid and who was there, only to Companions. Anyone else (or a missing id, or a pending person) gets the same "not found" page. The author also sees "Waiting to join: Name" for pending people; nobody else sees that line. Tapping a photo opens a viewer with previous, next, close, arrow keys and Escape.
- **AC-21**: Photos are shown only through signed links made after the access check. A link stays the same for a day so the browser can cache it. No public photo URL exists.
- **AC-22**: Only the author sees Delete. It asks to confirm, deletes the Moment with everything under it (spec 0002 AC-10), and returns to the Hearth with a message. A non author's delete request is refused.
- **AC-23**: Both screens work at 360, 768 and 1280 pixels wide (step 2 is one column on phones and two columns from 768). Touch targets are at least 44 pixels, everything works with a keyboard, and every status (uploading, failed, pending, done, error) is stated in words, not color alone.
- **AC-24**: Each Companion other than the author gets a "tagged" notification when the Moment is shared, and a pending person gets theirs when they accept (spec 0002 AC-12). Checked, not rebuilt.
- **AC-25**: Photos are reordered by dragging a thumbnail in the strip to a new place (amends AC-3, which first used Move earlier and Move later buttons). With a mouse a short drag starts it. On a touch screen a press and hold of about a quarter second picks the photo up, so a normal swipe still scrolls the strip. A plain tap or click still selects the photo. With a keyboard, Space on a focused thumbnail picks it up, the left and right arrows move it, Space drops it and Escape puts it back, and a screen reader says what was picked up, where it is now and where it was dropped, in words. Enter still selects. The selected photo stays selected after it moves. The order in the strip is the order saved. With one photo there is nothing to drag. The Move earlier and Move later buttons are gone.

## Decision

**Chosen option**: Option 1: One page with two steps, direct uploads that start on pick, a required typed title, and a people search with pending tags

Build `/new` as one client page fed by a server page that reserves the Moment id and a token, keep the sign route and direct upload flow from the first build, save with one Server Action, and add one list to the Moment (`pendingCompanionIds`) so a person you have sent a request to can be tagged before they accept.

**Implementation skills**: `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`)

## Feature design

**Screens**

- **`/new`** (server page, then a client `NewMoment`). The page calls `reserveMomentId()`, makes the reservation token, and loads the person's friends with `listFriends`, now including each friend's `username`. It passes id, token, `me` and friends to the client. Reloading makes a new id; photos uploaded under the old id are accepted orphans (spec 0001).
- **Step 1 (pick)**: a large "Add photos" button (a multi file input, `accept="image/*"`, `multiple`, which on iPhone offers library, camera and files) and a "Write without photos" link. Picking files, or the link, moves to step 2. There is no way back to an empty step 1; "Add more" on step 2 reopens the file picker.
- **Step 2 (compose)**, top to bottom on a phone, and two columns from 768 pixels (preview and strip on the left, fields on the right):
  - **Preview**: the selected photo shown large and uncropped, from the browser's prepared main file (a local blob link, freed when the photo changes or is removed), or a plain "Preparing" panel until it is ready. With no photos, this area is not shown.
  - **Strip**: small square thumbnails, each with a status mark in words. The selected one is outlined. Under the strip: Remove (for the selected photo), "Add more", and Retry when it failed. Photos are reordered by dragging the thumbnails (AC-25, below), not by buttons.
  - **Reordering** (AC-25): built with `@dnd-kit/core` and `@dnd-kit/sortable` (the stable line, no other package), a horizontal sortable list over the strip. Sensors: mouse starts after a 6 pixel move; touch starts after a 250 millisecond hold with 8 pixels of tolerance; keyboard starts on Space only (so Enter keeps selecting), moves with the arrow keys and cancels on Escape. Spoken updates are written in words, for example "Picked up photo 2 of 5", "Photo 2 is now position 3 of 5", "Dropped photo 2 at position 3 of 5", "Move cancelled, photo 2 is back at position 2 of 5". Each thumbnail keeps its name "Photo N, status" and adds the hint "Press Space to move this photo". The drag animation is off when the person prefers reduced motion. The reducer's `move` action (by one step) becomes `reorder` (photo id and new position); the photo list order is the saved order, so nothing on the server changes. The selected photo is tracked by id, so it stays selected after a move.
  - **Title** (required, one line) and **Caption** (several lines, with remaining count), then the three rows.
  - **Who was there**: `PeoplePicker` (below).
  - **Place**: an optional single line.
  - **Date**: a row that reads like `9 November 2026` and opens a `Dialog` holding `MomentDateField`, with Done and Today buttons.
  - **Share** and **Cancel**. While sharing, the button shows progress and is disabled.
- **`PeoplePicker`** (new client component, `src/components/moments/people-picker.tsx`): a search box above a short result list. Typing filters the friends list held in the page (no request per keystroke). Results are buttons with an avatar and display name (username in small text). A result already chosen is shown as chosen. When the text is a full valid username with no friend match, one extra row "Find @name" calls the existing `lookupPersonAction` and shows the outcome row of AC-8. Chosen people are chips with a remove button; pending ones say "Pending" in words. The number of matches is announced politely as the text changes. It uses the existing Circle actions (`lookupPersonAction`, `sendRequestAction`, `respondRequestAction`) and no new endpoint.
- **`/moments/[id]`** (server page, mostly as built): header, caption with line breaks kept, photo grid, "Who was there", and for the author "Waiting to join: …". The viewer no longer shows a caption line under each photo. Delete is author only.
- **Navigation and words**: the tab label and the page title are "New Moment" in `src/components/shell/nav.ts`, the Hearth button, the proxy rule and the messages. The word "Pin" is gone from every screen. The data layer keeps its function names (`pinMoment`, `reserveMomentId`); only what people see is renamed.

**Data model** (one addition to spec 0002):

| Entity | Field | Type | Notes |
|---|---|---|---|
| Moment | `pendingCompanionIds` | list of user ids, default empty | People the author sent a friend request to and tagged. Not Companions: no read access. Companions plus pending (the author included) are at most 30. |
| Moment | index `{ authorId: 1, pendingCompanionIds: 1 }` | compound index | Finds pending tags when a request is accepted, and counts them for the request line. Built with `pnpm db:indexes`. |

Keepsake keeps its `caption` field, but nothing sets it any more. Existing Moments have no such field, which reads as an empty list, so no backfill is needed.

**Search and friend rules** (spec 0005 stays true: no screen lists people outside your Circle or an open request with you).
- `listFriends` returns each friend's `username` too (a friend already knows it).
- `listRequests` incoming rows gain `taggedCount`, from one grouped query for all rows: Moments with `pendingCompanionIds: viewer`, grouped by `authorId`.
- `getMoment` returns `pendingPeople: PersonView[]` (display names of pending people) only when the viewer is the author, and an empty list for every other Companion. The shared `hydrate` and the Hearth and Lifeline lists never return `pendingCompanionIds`; a test checks this.
- The repair pass is `repairPendingTags(authorId)`, run when the author opens New Moment or one of their Moments, and `repairPendingTagsFor(personId)` when a person opens Circle. For each pending tag it applies the same rule as `resolvePendingTags`: accepted means resolve, no request means drop, still pending means leave.
- Account deletion, if it is added later, must remove the person from `pendingCompanionIds` as it does from `companionIds`.
- The cap counts the author once and both lists together, deduplicated, on the server and the same way in the picker.
- These rules live in a new `src/lib/data/tags.ts`, which `friends.ts` calls through one helper `onFriendshipChanged(a, b, outcome)`. This avoids an import cycle, because `moments.ts` already imports `friends.ts`. The helper runs after the friendship is saved, from every path that changes it: `respondFriend` accept, decline, `requestFriend` when it accepts a crossing request, cancel request and `unfriend`. Accept (either path) runs `resolvePendingTags`; decline, cancel and unfriend run `dropPendingTags`. A failure in the helper is logged by type only and swallowed (the friendship is already saved), and the repair pass below catches it.
- `resolvePendingTags(authorId, personId)`: first checks the friendship is accepted (if no request exists it drops the tags instead, and if the request is still pending it leaves them). Then, for each of the author's Moments that list the person as pending, one `findOneAndUpdate({ _id, pendingCompanionIds: person }, { $pull pending, $addToSet companionIds })`, and a "tagged" notification only when that update returned a Moment. Two runs at once therefore notify once, and a second run finds nothing.
- `dropPendingTags(a, b)`: removes `b` from `a`'s Moments' pending lists, and `a` from `b`'s, since either could have been the sender.
- `classifyTaggable(authorId, ids)` returns `{ friends, pending, invalid }`: friends are accepted friendships, pending are requests from the author that are still pending, anything else is invalid. `pinMoment` uses it, and the action uses it to name invalid people.

**State** (client, one reducer for photos as built, plus the page): `step: pick → compose`; each photo moves `preparing → uploading → ready`, or to `failed` (then `uploading` again on Retry); the page is `idle → sharing → shared`, or `sharing → error` (back to idle) or `sharing → signed_out` (banner, back to idle after sign in).

**Upload flow (per photo, in the browser)** is unchanged from the first build:
1. Read the file with `createImageBitmap(file, { imageOrientation: "from-image" })`. If it throws, mark `failed: "This photo can't be read in this browser."`.
2. Draw to a canvas with the longest side at most 2000 pixels and encode JPEG at quality 0.82. If the result is over 5 MB, try 0.7 then 0.6, then fail with "This photo is too large even after shrinking." Make a thumbnail with the longest side 480 pixels at quality 0.75. Re-encoding drops GPS data (spec 0001). Read `width` and `height` from the main image.
3. Call `POST /api/uploads/sign` with `{ momentId, token, size, thumbSize }`. Get back `{ key, thumbKey, putUrl, thumbPutUrl }`.
4. `PUT` the main file then the thumbnail with `XMLHttpRequest`, sending `Content-Type: image/jpeg` and `Cache-Control: private, max-age=31536000, immutable`. Progress comes from `upload.onprogress` of the main file. A failure retries once by itself, then shows Retry, which asks for new links.
5. A queue keeps at most 3 photos in flight and prepares one photo at a time.

**Tile messages** (exact wording, unchanged; each failed photo also shows Retry and Remove):

| Cause | Text |
|---|---|
| Browser cannot decode the file | This photo can't be read in this browser. |
| Over 5 MB after shrinking | This photo is too large even after shrinking. |
| Sign route 401 | Your session ended. Sign in again, then press Retry. |
| Sign route 403 (token) | This form has expired. Copy your text and start a new Moment. |
| Sign route 422 | This photo can't be uploaded. Remove it and try another. |
| Sign route 429 | Too many uploads just now. Wait a few minutes, then press Retry. |
| Network error or timeout on the upload | Upload failed. Check your connection and press Retry. |
| Storage refuses the upload (403) | Upload was refused. Press Retry. If it keeps happening, tell the person who runs Moments. |

**API surface**

| Endpoint or action | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/uploads/sign` (`src/app/api/uploads/sign/route.ts`) | POST | `momentId`, `token`, `size` 1..5242880, `thumbSize` 1..524288 | `key`, `thumbKey`, `putUrl`, `thumbPutUrl` | `getCurrentUser()` (401 JSON, never a redirect), plus token bound to this person and id | 401, 403, 422, 429. Unchanged from the first build. |
| `createMomentAction` (`src/app/actions/moments.ts`, replaces `pinMomentAction`) | Server Action | `id`, `token`, `title` (required), `year`, `month?`, `day?`, `story?`, `place?`, `companionIds`: string[] (friends and pending people together), `keepsakes`: `{key, thumbKey, width, height, bytes}[]` in strip order | redirect to `/moments/[id]?shared=1`, or `{ status: "error", fields?, message, photoIndex?, badPeople? }`, or `{ status: "signed_out" }` | `getCurrentUser()`; returns `signed_out` itself | invalid fields, a person who cannot be tagged (`badPeople` lists their ids), a photo missing or wrong size, id belongs to another Moment, bad token |
| `lookupPersonAction`, `sendRequestAction`, `respondRequestAction` (`src/app/actions/circle.ts`) | Server Actions | as built for Circle | as built | `verifySession()` | as built. Used by `PeoplePicker` as they are. |
| `deleteMomentAction`, `fullPhotoUrlAction`, `signedPhotoUrl(key)` | as built | as built | as built | as built | as built |

Inputs are checked with Zod at the action and the route, then the data layer applies its own rules again. Field level errors (`fields`) come from Zod only; errors thrown by the data layer map to the top level `message` through `src/lib/messages.ts`. `keepsakes[].caption` is no longer accepted.

**Session handling**: `src/proxy.ts` lets Server Action POSTs to `/new` and everything under `/api/uploads/` through, because those handlers answer a signed out person with data (`signed_out` or 401 JSON), not a redirect. `handlesOwnSession` in `src/lib/proxy-rules.ts` changes its path from `/pin` to `/new`. The client treats any unexpected redirect or HTML reply from the action as signed out. Pages still redirect to sign in as before. `verifySession()` is not used inside `createMomentAction` or the sign route.

**Repeat share order of steps** in `createMomentAction` (as built, with two additions): (1) check session and token; (2) `getMoment(viewerId, id)` and, if it succeeds and `authorId` is the viewer, redirect to it; (3) check each photo with `objectSize` so the failing photo number can be returned; (4) classify the tagged people with `classifyTaggable`, and if any are invalid return `badPeople`; (5) call `pinMoment`; (6) if it throws a duplicate key, `MOMENT_EXISTS` or a keepsake key error, call `getMoment` once more and redirect if the author matches; (7) after a successful save, run `resolvePendingTags` once for each pending person. It checks the friendship itself: a request accepted a moment before the save is resolved, a request cancelled or declined a moment before is dropped, and a still pending one is left.

**Value sourcing**

| Action | Value produced / displayed | Source |
|---|---|---|
| `/new` page | Moment `id` | `reserveMomentId()` (spec 0002), made on each page load |
| `/new` page | reservation `token` | `makeReservation(userId, momentId)` in `src/lib/reservation.ts` (as built): signed with HMAC SHA 256 under a key derived from `SESSION_SECRET`, 6 hours, compared in constant time. The save accepts an expired token when user and id match; the sign route does not |
| `/new` page | friends to search, with `username` | `listFriends(viewerId)`, viewer from the session, extended with `username` |
| Date row | the starting date | the browser: `new Date()` read once in an effect after the page mounts, using its local year, month and day. Sent as `year`, `month` (1 to 12, no zero) and `day` text; the server pads and then `parseEventDate` checks the date is real. The server never computes today. The Today button reads the clock again. "Changed" for the leave guard means different from the value read on mount |
| Title | the Moment title | typed by the person; no default. Trimmed, 1 to 120 characters, checked by Zod and again by `pinMoment` |
| Caption | the Moment `story` | the caption box, trimmed, up to 5000, empty becomes none |
| Strip | big preview image | the prepared main file in the browser (local blob link), not a server link |
| `PeoplePicker` | filtered friends | the list from the page, matched in the browser on display name and username |
| `PeoplePicker` | lookup outcome and status | `lookupPersonAction`: `findUserByUsername` (exact) then `friendStatusWith(viewerId, personId)` |
| `PeoplePicker` | pending chip | a successful `sendRequestAction`, or a lookup status of `sent` |
| `createMomentAction` | `authorId` | session user, never an input (spec 0002) |
| `createMomentAction` | `eventDate` text | built on the server from `year`, `month`, `day`, then `parseEventDate` checks the calendar |
| `createMomentAction` | Companions versus pending | `classifyTaggable(authorId, companionIds)`: accepted friendship, or a pending request from the author |
| `createMomentAction` | Keepsake `width`, `height`, `bytes` | the browser, from the shrunk image (`bytes` also checked by `HeadObject`) |
| `createMomentAction` | Keepsake order | the order of the array sent; the data layer creates ids in that order (spec 0002) |
| `createMomentAction` | "already shared" on a repeat | `getMoment(viewerId, id)` succeeds, so go to that Moment |
| Moment page | date text | month names from a fixed English list, cut from the stored `eventDate` text; no timezone involved |
| Moment page | photo URLs | `signedPhotoUrl(thumbKey)` for each tile, made after `getMoment` passed. The full size link is made only when a photo is opened, by `fullPhotoUrlAction` |
| Moment page | "Waiting to join" names | `pendingPeople` from `getMoment`, resolved from `pendingCompanionIds`, filled only when the viewer is the author (empty for every other Companion) |
| Moment page | whether Delete shows | `moment.authorId === session userId` |
| Moment page | the "Moment shared" message | `?shared=1` in the address, shown once by a client toast and then removed from the address |
| Delete | the "Moment deleted" message | `?deleted=1` on the Hearth address, shown once (as built) |
| Circle request row | "also tagged you" count | `taggedCount` from `listRequests`: one grouped count by sender over Moments that list the viewer as pending |
| Tagged notification on accept | recipient, actor, Moment | recipient the accepter, actor the author, one per Moment moved by `resolvePendingTags` |
| `signedPhotoUrl` | stable link per day | presign with `signingDate` at the start of the current UTC day and `expiresIn` 172800 seconds (as built) |

**Key invariants**
- Every `key` saved begins with `moments/<id>/` for the id in the token (spec 0002 AC-17), and each key is unique.
- The token's user and id must match the session user and the id being saved, on both the sign route and the save action.
- Photos are saved in the order of the array; the data layer keeps that order.
- A Moment id is saved at most once; a repeat share for the same id and author opens the existing Moment.
- Only accepted friends are ever in `companionIds`. A person is in `pendingCompanionIds` only while the author has a pending request to them. The two lists never overlap.
- A pending person can never read the Moment, its photos or its title. `findReadableMoment` looks at `companionIds` only.
- Companions plus pending plus the author never exceed 30.
- Photo links are never made before the access check passes, and never logged.

**Security model**
- `/new`, `/moments/[id]`, the sign route and the actions need a valid session, even though `src/proxy.ts` already guards the paths.
- Companions only: a stranger, a pending person, or a former friend who was never a Companion gets the same not found page as a missing id (spec 0002 AC-7).
- Pre tagging cannot be used to read anything: a pending tag only turns into access after the person accepts a request they were sent, and they see only "also tagged you in a Moment" until then. Declining drops the tag without showing them the Moment. This keeps spec 0005's rule that no screen reveals people outside your Circle, and it adds no new way to find a username: the lookup is the same exact, rate limited one.
- The sign route fixes type and exact size into each upload link, and the share checks each main photo with `HeadObject` at the declared size (as built). `content-length`, `content-type` and `cache-control` must be among the signed headers, and a test checks this.
- The bucket stays private. CORS must allow `PUT` from the production origin, localhost and preview URLs, with both `content-type` and `cache-control` in `AllowedHeaders`, or every upload fails as a silent network error (spec 0001).
- Errors shown to people are plain words from `src/lib/messages.ts`. No raw error, token or signed link is logged or shown. The save and sign code never logs tokens, links or usernames typed into search.
- No compliance regime applies beyond what spec 0002 states.

**Edge cases and failure handling**
- A file that is not an image or cannot be decoded (some desktop browsers, HEIC): that photo fails with the "can't be read" message; the rest continue.
- A 16th photo: the picker stops adding and says "You can add up to 15 photos."
- Upload network failure: one automatic retry, then Retry; leaving it unretried blocks Share until the photo is removed.
- A signed link that expires while a photo waits in the queue: signing runs right before each upload.
- Share finds a photo missing or the wrong size: the action returns `photoIndex`, the page stays, the message says "Photo N didn't finish uploading", and that photo is marked failed so it can be retried.
- The page was open past the 6 hour token life: sign links are refused, but Share still works when user and id match.
- Share loses its reply, then repeats: AC-17 opens the existing Moment.
- Two tabs open `/new`: each has its own id and token, so they never clash.
- Session ends: AC-18. If a different person signs in, the token no longer matches; the action says "Start a new Moment" and the page keeps the text for copying.
- A person tagged as pending is no longer pending at share time (the request was cancelled or declined, even in the instant between sorting and saving, where the after save pass drops the tag): `badPeople` names them and the message says "One of the people you tagged can't be added any more. Remove them and share again." A person who accepted a moment ago is an accepted friend by then and simply becomes a Companion.
- The accept happens in the instant between sorting the people and saving: the second `resolvePendingTags` pass after saving closes this.
- The friendship is saved on accept but the pending move fails: the tag stays pending although the pair are friends. This is rare, logged by type only, and the repair pass (run when the author opens New Moment or a Moment, or the person opens Circle) resolves it.
- A friend request sent from the box, then the Moment cancelled: the request stands, and AC-9's line says so.
- In app links (the tab bar) are not intercepted by the leave guard. Only closing the tab, reloading and Cancel ask. The browser back button inside the app is not caught. This is accepted.
- Delete: pending tags go with the Moment. If an R2 delete fails after the rows are gone, a leftover file is accepted (spec 0002).

**Configuration required**:
- No new variables. Uses `SESSION_SECRET` (token), `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
- Prerequisite: the R2 CORS rule from spec 0001 must exist before any upload works.
- Run `pnpm db:indexes` after the data change, to build the new index on `moments`.

**Critical test scenarios** (each maps to an acceptance criterion in ## Requirements):
- Happy path: sign in, pick no photos, type a title, share, land on the Moment page with the message and today's date shown, verifies **AC-1**, **AC-2**, **AC-4**, **AC-6**, **AC-20**
- Happy path: pick three photos, drag one to a new place, remove one, write a caption, tag a friend, share, see photos in the chosen order, verifies **AC-3**, **AC-5**, **AC-7**, **AC-13**, **AC-15**, **AC-24**
- Date rules: starts as today in the device's day, year only, year and month, full date, 31 February blocked, year 1849 refused; a device clock near midnight keeps its local day, verifies **AC-6**
- Search: typing filters friends by name and username, `@` ignored; an unknown full username finds a person; a bad or unknown name says "No one has that username."; the 31st lookup in 15 minutes is refused; no list of strangers ever appears, verifies **AC-7**, **AC-8**
- Pre tag: send request and tag shows a pending chip; share saves a pending tag and the person cannot read the Moment; accept moves them to Companions and sends a "tagged" notice; decline, cancel and unfriend drop the tag; Circle shows "also tagged you", verifies **AC-9**, **AC-10**, **AC-11**, **AC-12**, **AC-20**
- Pre tag crossing and race cases: the tagged person sends you a request instead of accepting (tags resolve once, one notice); two accepts at once notify once; a lookup that returns "accepted" gives a friend chip; sending a request that comes back "accepted" gives a friend chip; the 31st person is blocked before any request is sent; a person is never listed twice, verifies **AC-7**, **AC-8**, **AC-9**, **AC-11**
- Privacy: a pending person gets not found; `pendingCompanionIds` never appears in the Hearth, Lifeline or any list result; only the author sees the waiting line, verifies **AC-20**
- Failure case: a person tagged as pending whose request was cancelled before share is named and refused; one who accepted just before share becomes a Companion, verifies **AC-10**
- Failure case: a photo that fails to upload blocks Share until removed or retried, verifies **AC-14**, **AC-15**
- Failure case: share pressed twice, and a repeat after a lost reply, give one Moment, with and without photos, verifies **AC-17**
- Failure case: session cookie removed before Share shows the banner and keeps the page, verifies **AC-18**
- Failure case: a file missing in R2 at share is named and no Moment is created, verifies **AC-14**
- Auth and permission: sign route refuses a missing, expired, wrong person or wrong id token, a size of 0 or over 5 MB, and the 61st request, verifies **AC-16**
- Auth and permission: a stranger, a pending person and a non Companion get not found, verifies **AC-20**, **AC-21**
- Auth and permission: a non friend id as Companion is refused; a non author delete is refused, verifies **AC-10**, **AC-22**
- Unit: `signedPhotoUrl` returns the same link twice in a UTC day; an upload link lists `content-length`, `content-type` and `cache-control` as signed headers; token make and check round trip, tamper, wrong user and expiry, verifies **AC-16**, **AC-21**
- Unit: `classifyTaggable`, `resolvePendingTags` twice in a row, `dropPendingTags` both directions, the cap of 30 with pending counted, verifies **AC-10**, **AC-11**
- Component tests (happy-dom): the two steps, the strip and preview with each status, reordering by the keyboard (pick up, arrow, drop, cancel) with its spoken updates and Enter still selecting, a one photo strip that cannot be dragged, the people search and chips, the date row and dialog, the leave guard, verifies **AC-2**, **AC-3**, **AC-6**, **AC-7**, **AC-19**, **AC-25**
- Manual checks at 360, 768 and 1280 wide with keyboard only, and on a real iPhone, verifies **AC-23**

## Migration plan

**Strategy**: strangler, in one deploy. The first build of this feature (the Pin a Moment form at `/pin`) has not been released, so no person depends on the old screen and no data has to change.
**Phases**:
1. Add `pendingCompanionIds` and its index, the data functions and the Circle hooks. Old and new code both work, because the field defaults to empty.
2. Add `/new` with the two steps and the people search, and point the tab, the Hearth button and the proxy rule to it.
3. Remove the old `/pin` page, `PinForm`, the friends checklist, per photo caption inputs, and `pinMomentAction` in the same change. Old and new must not coexist.
**Rollback**: revert the commit. The extra field and index are harmless to leave in place.
**Risks**: a Moment shared with pending people is saved before they accept, so a bug in the accept step would leave them out. The tests above and the repair pass cover it.

## Build plan

Approach: **Skateboard** (project default). What the first build already produced is reused as it is: `src/lib/reservation.ts`, the sign route and its tests, `src/lib/photo-prepare.ts`, `use-photo-uploads.ts`, `MomentDateField`, the Moment page, the viewer, Delete and the upload link code in `src/lib/r2.ts`. Slice 1 is a usable whole without pre tagging: the renamed two step flow, title, caption, date row and search over friends. Pre tagging and the exact lookup come next, then polish.

1. [x] Rename for people: the tab, page title and Hearth button say "New Moment"; the route is `/new`; `handlesOwnSession`, its test and the proxy use `/new`; the messages say "Moment shared"; the styleguide, `messages.ts` and `src/lib/data/AGENTS.md` lose the word "Pin"; remove `/pin`; keep the tab highlight working on `/new`, satisfies **AC-1**
2. [x] Data: add `pendingCompanionIds` and its index to the Moment model; add `username` to `listFriends`; add `classifyTaggable`; let `pinMoment` take friends and pending people with the cap of 30; add `src/lib/data/tags.ts` with `resolvePendingTags`, `dropPendingTags` and the repair functions, called through one helper from accept, the crossing accept in `requestFriend`, decline, cancel and unfriend; add `taggedCount` (one grouped query) to `listRequests`; let `getMoment` return `pendingPeople` for the author only, never from `hydrate`; tests on in memory MongoDB; run `pnpm db:indexes` (run, index live), satisfies **AC-10**, **AC-11**, **AC-12**, **AC-20**, **AC-24**
3. [x] Action: replace `pinMomentAction` with `createMomentAction` (no captions, the people sorting, `badPeople`, the second resolve pass, `?shared=1`), and the matching messages, satisfies **AC-4**, **AC-10**, **AC-17**, **AC-18** (the proxy rule for `/new` is in task 1)
4. [x] Build `PeoplePicker`: friends filter, chips, the exact lookup row, send request, accept, pending chips, the friend chip for an accepted result, the cap of 30 and the explanation line, with tests, satisfies **AC-7**, **AC-8**, **AC-9**
5. [x] Build the two step `NewMoment` page: step 1, the preview and strip, title, caption, place, the date row (read after mount) and dialog, Share and Cancel, and the repair call on open; reuse the upload hook; remove per photo captions, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-13**, **AC-14**, **AC-15**
6. [x] Update the Circle request row with the "also tagged you" line, satisfies **AC-12**
7. [x] Update the Moment page: "Waiting to join" for the author, the message, no photo captions in the viewer, satisfies **AC-20**, **AC-21**
8. [x] Leave guard for the new fields, satisfies **AC-19**
9. [x] Remove the superseded code: `/pin`, `PinForm`, the checklist, caption inputs, `pinMomentAction`, and anything that now has no caller; typecheck, lint and build clean
10. [ ] Tests for the criteria above, layout and keyboard checks at 360, 768 and 1280, and a real iPhone pass (automated tests are written; the manual width, keyboard and iPhone checks are still to do), with regression checks for the sign route (**AC-16**) and Delete (**AC-22**), satisfies **AC-23** and the rest

## Consequences

**Positive**:
- Sharing a memory takes a photo or two and a title, and feels like posting, not paperwork.
- The date and the people are quick to set, and old memories are easy to fix.
- A person who has not joined your Circle yet can still be part of a Moment as soon as they accept, even though Moments cannot be edited in Release 1.
- Large photos never pass through a serverless function, and progress is real. The upload and safety work from the first build is kept.
- The search adds no new endpoint and no new way to discover usernames.

**Negative / tradeoffs**:
- Reordering by dragging adds two small packages (`@dnd-kit/core`, `@dnd-kit/sortable`). On touch screens a photo is picked up by press and hold, which is a little less discoverable than a button, so the hint text and the spoken updates carry that.
- Composing a Moment can send a friend request as a side effect, and the request stays even if the Moment is cancelled. The screen says so.
- A pending tag is a second kind of tag, with its own rules to keep in step with friend requests (accept, decline, cancel, unfriend). The accept step can leave a tag behind if its second write fails.
- A person who accepts is added to a Moment they have not seen, which is why they are told in advance that one is waiting. Other Companions are not told who is waiting, so a late joiner can be a surprise to them. This was the engineer's choice: only the author sees the waiting line.
- Per photo captions are gone, so a photo can no longer have its own words. The field stays unused in the Keepsake model.
- A required typed title still asks for a little effort. This was the engineer's choice over a generated title.
- The default date can be wrong for an old memory; the date row is always visible so it is easy to see and change.
- Photos picked and then abandoned stay in R2 as orphans (accepted in specs 0001 and 0002).
- The leave guard does not catch taps on in app links.
- The photo code (decode, canvas, XHR) runs only in browsers and needs manual checks on a real iPhone.
- A copied photo link works for up to two days after access is lost (24 to 48 hours).
- No drafts: closing the tab loses the page.

**Neutral**:
- Moments still cannot be edited in Release 1 (spec 0002).
- The Moment page has no Echoes section until feature 8.
- The data layer keeps the older names (`pinMoment`, `reserveMomentId`); only what people see is renamed.
11. [x] Reorder by dragging: add `@dnd-kit/core` and `@dnd-kit/sortable`; make the strip a sortable list with the three sensors and spoken updates above; change the `move` action to `reorder`; remove the Move earlier and Move later buttons and the `onMove` prop; update the `PhotoTiles` tests that used the buttons and add the keyboard, cancel and one photo cases; check press and hold on a real phone, satisfies **AC-25** (and AC-3, AC-23)

## Follow-up

- [ ] Confirm the R2 CORS rule exists before the first upload test (spec 0001).
- [ ] Test the photo flow on a real iPhone (HEIC from the library, a large camera photo, a slow connection).
- [ ] Update spec 0002: the Moment gains `pendingCompanionIds`, and AC-4 now allows a pending tag for a person the author has a pending request to. Also say a read link lasts 24 to 48 hours.
- [ ] Update spec 0005: `listRequests` gains `taggedCount`, and accept, decline, cancel and unfriend now also touch pending tags.
- [ ] Update spec 0001 where it says a read link lasts 24 hours.
- [ ] Spec 0004's open item (year only date) is closed by `MomentDateField`; tick it there when built.
- [ ] Update `docs/scope/scope.md`: feature 5 is now "New Moment", with the new description, "Done when" line and sub boxes; the product word "Pin a Moment" in the word table and the Moment definition should read "New Moment".
- [ ] If account deletion is added, remove the person from `pendingCompanionIds` as well as `companionIds`.
- [ ] Skills not yet in `AGENTS.md`: `vercel-react-best-practices` and `nextjs-app-router-patterns` belong in root `AGENTS.md` under `## Agent skills`.
- [ ] Check drag by press and hold on a real iPhone and an Android phone, including that swiping still scrolls the strip (AC-25).
- [ ] Cleanup of abandoned uploads stays deferred (scope Deferred list).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
