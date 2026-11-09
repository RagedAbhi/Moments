# 0010. Social feed: likes and quick Echoes

**Date**: 2026-11-09
**Status**: In Progress

## Summary

The Hearth becomes a single column feed. Each Moment is one post: who shared it, a photo carousel, a heart and an Echo button, who liked it, the caption, the latest two Echoes and a one step field to add an Echo without leaving the feed. The feed loads 10 posts at a time as you scroll. The Moment page becomes the same post followed by the full Echo thread and a sticky "Add an Echo" bar. Likes are new: one list of liker ids on the Moment, open to the same people who may add Echoes. Navigation moves to a top bar on every screen width, with the phone tab bar kept at the bottom.

## Context

> ⚠️ Premise note: the scope header and spec 0004 say the look should feel "like a family album, not a social feed". This feature changes that on purpose (feature 14). The privacy rules do not change: only people who can already read a Moment see its post, and only friends of the author can like or add. Spec 0004's wording should be brought in line by `/sync`.

Spec 0009 (in progress) gave the Moment page an Echo section with a large box and a mention row. The Hearth shows each Moment as a card in a grid, with no likes and no way to add an Echo without opening the Moment. The app frame is a left sidebar from 768px up and a floating tab bar below it.

Facts that shape the design:
- Who may interact is already decided in 0009: a Companion who is the Moment's author or an accepted friend of the author may add Echoes. A former friend who was a Companion keeps read access and cannot add. A person who was only mentioned can read and cannot add.
- A Moment holds at most 30 Companions (`LIMITS.companionsMax`), and only Companions can like. A list of likers can never pass 30.
- The feed shows up to 15 photos per post (`LIMITS.momentKeepsakesMax`), the latest two Echoes and like names. That is more data per item than today's card.
- Lean reads in this codebase skip Mongoose defaults, so older Moments will have no `likedByIds` at all (the same reason `pendingCompanionIds` is read with a fallback).
- Echo ids are reserved by the server before an Echo is shared, so a retry never makes a second Echo (0009 AC-4).
- The Notifications inbox (feature 11) is not built, so a like has nowhere to show up for the author yet.
- The Hearth page keeps its loaded posts in client state, so a full page refresh would throw away what the person scrolled through.

## Requirements

**User stories**:
- As a friend who was tagged, I want to like a Moment from the feed, so that I can say "I love this" in one tap.
- As a friend who was tagged, I want to add an Echo from the feed in one step, so that I do not have to open every Moment.
- As anyone who can read a Moment, I want to see who liked it and the latest two Echoes, so that the feed shows what the family is saying.
- As a person on a phone or a laptop, I want the same navigation at the top and a single column I already know how to read.
- As a mentioned friend who cannot like or add, I want to read posts without buttons that do not work for me.

**Acceptance criteria** (the contract, each independently checkable):

*Navigation and feed*
- **AC-1**: Signed in pages have a top bar at every width, sticky at the top, and no sidebar. At 768px and wider it holds the wordmark (links to the Hearth) on the left, then the links Hearth, Circle and Settings, and a "New Moment" button on the right. Below 768px it holds the wordmark, and the existing bottom tab bar stays for the destinations. The Circle request badge still shows (spec 0005 AC-4) with its accessible name. The Notifications link stays hidden until feature 11. The current page is marked in words for assistive tools, not color alone.
- **AC-2**: The Hearth shows posts in one column, no wider than about 40rem, centered, newest shared first. The first 10 posts come with the page. The next 10 load by themselves when the person scrolls near the bottom (about 600px before it). A post never appears twice within the list (the list keeps its own set of loaded Moment ids and drops repeats). While loading, a status line says "Loading more Moments". If loading fails, the loading stops, a message appears with a "Try again" button, and it does not retry by itself. At the end of a feed with at least one post, "You are all caught up" is shown. The empty Hearth invitation from spec 0009 AC-9 is unchanged.
- **AC-3**: A post shows, top to bottom: a header with the author's avatar, the author's name ("You" for the viewer), the event date and the place; the photo carousel; an action row with the heart, the Echo button and their counts; the "Liked by" line; the caption (the title in bold, then the story cut to 3 lines with a "more" link to the Moment page when it is longer); the latest Echoes; and the Echo field. A Moment with no photo shows the existing gradient placeholder in the carousel's place. The title and the header link to the Moment page. The avatar is the existing initials `Avatar` (a person has no image, only an id and a display name).
- **AC-4**: The carousel shows every photo of the Moment (up to 15). The first photo loads at once and the rest load as they come near. Swiping or scrolling sideways moves one photo at a time and snaps. Previous and next buttons (at least 44px, hidden on the first and last photo) and a "2 of 5" counter make it usable with a keyboard and a mouse. A Moment with one photo shows no buttons or counter. A photo that fails to load, or whose signed link has expired because the page was left open (links last 2 days), shows the placeholder, and the rest still work. The frame has the shape of the first photo (its stored width and height) kept between 4:5 and 1.91:1, and every photo fits inside it without cropping people out (fit, not fill). The first slide uses the full size photo link so it is sharp on 2x screens. The other slides use the thumbnail link. In the feed a single tap on a photo does nothing special.

*Likes*
- **AC-5**: A person may like a Moment only when all of these hold: they are a Companion of it, and they are the Moment's author or an accepted friend of the author. A Companion who is no longer a friend of the author may remove a like they gave earlier, but not add one. Someone who is only mentioned may do neither (refused as `NOT_COMPANION`). A stranger or a missing id gets `NOT_FOUND`. The author may like their own Moment. The viewer always comes from the session.
- **AC-6**: The heart is a button with an accessible name ("Like" or "Unlike") and `aria-pressed`. Pressing it changes the heart and the counts at once, and the server is asked to set the wanted state ("liked" or "not liked"), never to toggle. A repeat press, a double submit or a retry after a lost reply cannot count twice. If the server refuses or fails, the heart goes back and a short message says why. After success the like list shown is the one the server returned. One person's like or unlike (including their own double tap, see AC-7) never needs the page to reload. Each post sends one like request at a time. A press made while one is waiting only records the newest wanted state, which is sent when the first reply arrives, and a reply that is older than the newest press never changes what is shown. So a quick like then unlike cannot leave the heart in the old state.
- **AC-7**: Double tapping (or double clicking) the carousel likes the Moment, and never unlikes it. If the viewer may not like, nothing happens. A heart shape shows for about 0.8 seconds over the photo, and not at all when the person prefers reduced motion (the heart button still changes). The heart button is the way to like with a keyboard.
- **AC-8**: "Liked by" shows the names of the people who liked, "You" first when the viewer liked, then the newest likes. With 1 or 2 names it reads "Liked by Ana" or "Liked by You and Ana". With more it shows the first 2 names (when the viewer has not liked, the 2 newest likers) and reads "Liked by You, Ana and 3 others", where "3 others" is a button that opens a dialog titled "Liked by" listing everyone with their avatar. A single remaining person reads "and 1 other". With no likes the line is not shown. Everyone who can read the Moment sees the names, mentioned readers included.
- **AC-9**: Like and Echo counts sit beside their buttons ("3 likes", "5 Echoes"), with the words available to assistive tools. Singular forms are used for one ("1 like", "1 Echo"). A count of 0 is shown as 0.
- **AC-10**: A like is limited to 60 like or unlike requests per person in 15 minutes. Past that the heart goes back and the message is "You have liked a lot of Moments. Please try again in about 15 minutes." A like notifies the author once per liker per Moment (spec [0011](0011-notifications-inbox.md) AC-8).

*Echoes in the feed*
- **AC-11**: Under the caption a post shows the latest two Echoes (the newest two, the older of them first): the author's name in bold and the words cut to 2 lines. When the Moment has 3 or more Echoes a "View all 5 Echoes" link opens the Moment page at its Echo thread (the anchor `#echoes` on the "Echoes (N)" heading). With none, a post shows no Echo lines. The Echo button focuses the Echo field when the viewer may add. Otherwise (a former friend, a reader, or a Moment that already holds 100 Echoes, where no field is shown) it links to the thread on the Moment page.
- **AC-12**: A viewer who may add an Echo (0009 AC-3) sees a one line field "Add an Echo" under the latest Echoes. It grows with the words up to 6 lines and holds up to 2000 characters, with the remaining count shown from 200 characters left, and an over the limit message that blocks Share. Share is disabled with a line saying why until there are words. Share sends with its button, or with Ctrl or Cmd plus Enter. Any other viewer sees no field. A Companion who is no longer a friend of the author sees "You can read this Moment, but you can only add Echoes and likes while you are friends with <author name>." in its place. A Moment with 100 Echoes shows "This Moment has 100 Echoes, the most it can hold.". A mentioned reader sees neither the field nor a line.
- **AC-13**: The field gets its Echo id and its list of people to mention from the server only when the field is first focused (one request). Share stays disabled with "Getting ready..." until they arrive. If that request fails, a message and a "Try again" button appear, and the words typed so far stay.
- **AC-14**: Typing "@" at the start or after a space opens a list under the field of the people the viewer may mention (0009 AC-5 rules: accepted friends of the viewer and of the Moment's author, not already Companions, not the viewer, at most 10 chosen). Typing after the "@" filters at once, not case sensitive, by name or username. Up and down arrows and Enter, or a tap, choose a person. Choosing removes the typed "@ana" from the words and adds a removable chip under the field. Escape or a click outside closes the list. At 10 chips the list is disabled with "An Echo can mention up to 10 people.". With nobody to mention it says "There is no one to mention yet." Under at least one chip the line "Mentioned people can read this whole Moment, including its photos and Echoes." shows.
- **AC-15**: Share adds exactly one Echo, with every rule of spec 0009 unchanged: the same Echo id sent twice makes one Echo (AC-4), every mention is checked and the people who fail are named (AC-7), a Moment holds 100 Echoes (AC-12), 20 Echoes in 15 minutes (AC-13), notifications are created by the data layer as today (AC-11). On success the field clears, takes a fresh Echo id, a message says "Echo added", and the post's Echo count and latest two Echoes update from what the server returned, without reloading the feed. If the server returns no next id (the Moment just reached 100 Echoes, or the person lost the right to add), the field is replaced by the matching line from AC-12, chosen from the returned `preview.echoCount` and relation. Leaving the page (closing the tab or reloading) with unsent words or a chosen mention in any field asks first. All composers on a page share one registry of unsent fields and one `beforeunload` listener. Links inside the app are not guarded, as in spec 0009. If the session ends, the field shows the sign in banner of 0009 AC-16 and keeps its words.

*Moment page and readers*
- **AC-16**: The Moment page (`/moments/[id]`) shows the same post as the feed, in the same single column, with the full story, with every Echo listed below it (spec 0009 AC-1 list, delete and Remove buttons, reader line, former friend line and 100 Echo line unchanged), then "Who was there", then Delete Moment for the author. The sticky "Add an Echo" bar replaces the large Echo box and mention row of spec 0009: it is the same field as AC-12 to AC-15, stuck to the bottom of the screen above the phone tab bar, and never covered by the tab bar or the phone keyboard. On this page a button on the photo (44px, "Open photos") opens the existing full screen viewer. The "Echoes (N)" heading carries the real count.
- **AC-17**: A viewer who is only mentioned (not a Companion) sees posts and the Moment page with the photos, the like count and names, the Echoes and the counts, and no heart button, no Echo field and no sticky bar. The "You were mentioned in" section stays a separate section above the main feed, with the same post design, up to 10 posts per press (the data pages by Echo rows, so a page can hold fewer posts), and a "Show more" button (not infinite scroll). A Moment appears once in the section, and one the viewer is a Companion of is left out of it (spec 0009 AC-9). The same Moment may appear in both the mentioned section and the main feed only when the viewer is a Companion, which the filter prevents.
- **AC-18**: Likes and Echoes by other people appear when the page is loaded or reloaded, not live. A post whose Moment was deleted in the meantime answers any like or Echo with "This Moment is no longer available." in the post, and its buttons are disabled. The actions answer `{status:"gone"}` for this (today `addEchoAction` turns "not found" into the generic message, so it changes).

*Data and quality*
- **AC-19**: Likes are stored as `likedByIds` on the Moment (no new collection). Every id in it belongs to a Companion, appears once and the list holds at most 30. Deleting the Moment removes its likes with it. A Moment without the field counts as having no likes.
- **AC-20**: The top bar, the feed, a post, the carousel, the composer and the dialogs work at 360, 768 and 1280 pixels wide with no sideways scrolling of the page. Every control is at least 44px tall, can be reached and used with a keyboard, shows a visible focus, and every state (loading, error, limit, liked, disabled) is said in words, not color alone. Motion respects the reduced motion setting.

## Options considered

### Option 1: Likes as a list on the Moment, posts built from the existing data, one shared Echo field

Store likers in `Moment.likedByIds`. Add one read per page for Echo counts and latest Echoes. Rebuild the Hearth and the Moment page around one `Post` component and one `EchoComposer`. Replace the sidebar with a top bar.

**Pros**:
- No new collection or index. A like is one atomic write, and the feed already loads the Moment, so the likers come with it.
- The list is bounded by the 30 Companion cap.
- One composer means the 0009 rules (limit, repeat share, leave guard, signed out banner) live in one place.

**Cons**:
- A post carries much more data than a card, so the first load is heavier.
- A list on the Moment cannot answer "which Moments did this person like" cheaply. That is not needed now.
- Replacing the EchoBox and the Moment page layout touches code from spec 0009 that is still being finished.

### Option 2: A separate likes collection

One document per person per Moment with a unique index.

**Pros**:
- Fits likes opening to many more people, or to likes on Echoes, later.

**Cons**:
- A count and names query for every post in the feed, a new index to build, and cleanup when a Moment is deleted, all for a list that never passes 30.

### Option 3: Keep the cards and add likes and a quick Echo to them

Leave the grid and the sidebar. Add a heart and a small field to `MomentCard`.

**Pros**:
- Least change to what exists.

**Cons**:
- Does not deliver the feed the scope asks for (single column, carousel, top navigation, same post on the Moment page), so the Moment page and the Hearth would still look like two different things.

## Decision

**Chosen option**: Option 1: Likes as a list on the Moment, posts built from the existing data, one shared Echo field

Add `likedByIds` to Moments, one `setLike` rule in the data layer, and rebuild the Hearth and the Moment page around one `Post` component and one `EchoComposer`, under a top bar.

**Implementation skills**: `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `vercel-composition-patterns` (`vercel-labs/agent-skills`, `.agents/skills/vercel-composition-patterns/`)

## Rationale

The likers can only be Companions and a Moment has at most 30 of them, so a list on the Moment is bounded, needs no join and no index, and arrives with the Moment the feed already reads. A separate collection would buy flexibility the scope does not ask for. Likes must also be safe to repeat, so the browser sends the state it wants and the server uses an atomic add or remove. This is why the heart cannot drift from the truth when a phone retries a request.

One composer for the feed and the Moment page follows from the scope ("the Moment page becomes the same post"). Keeping both the old box and a new sticky bar would put the same rules in two places and give a person two spots with unsent words. The engineer chose to keep it in one place.

Updating a post after an Echo is added is done by returning the count and latest two Echoes from the action itself, not by refreshing the page. The engineer chose "refresh the post's data from the server". This keeps that choice, since the data still comes from the server and nothing is made up on the device, while avoiding the loss of the scrolled feed that a page refresh would cause (the feed list holds its loaded pages in client state).

Runner ups for the calls made without a question: the like call as a toggle (rejected, it breaks on retry); the heart waiting for the server (rejected, it feels slow, and the rollback is small); reserving an Echo id for every post when the page renders (rejected, 10 extra reads per page for fields most people never use); a friend lookup per post (rejected, one `acceptedFriendsAmong` call per page covers all 10).

## Feature design

**Data model**:

| Entity | Change | Fields |
|---|---|---|
| Moment | one new field | `likedByIds`: array of user ids (`ref User`), default `[]`, at most `LIMITS.companionsMax` (30), each id also in `companionIds`, no repeats |
| Echo, Keepsake, Friendship | none | read only here |

No new collection and no new index. Because lean reads skip defaults, every read treats a missing `likedByIds` as `[]`. Deleting a Moment (`deleteMoment`) deletes the document, so its likes go with it. A person who stops being a friend of the author keeps their like until they remove it themselves.

**State transitions**: a like is either present or absent for a person. Absent to present needs AC-5. Present to absent needs only being a Companion.

**Data layer changes** (`src/lib/data/`):

| Function | Change |
|---|---|
| `models/moment.ts` | Add `likedByIds` (see above). |
| `LIMITS`, `THROTTLE`, `throttle.ts` | `LIMITS.feedPageSize = 10`, `LIMITS.feedEchoPreview = 2`, `THROTTLE.likesMax = 60`, new `likeKey(userId)` returning `like:<userId>`. |
| Error codes | New `CANNOT_LIKE` (a Companion who is not the author or a friend of the author). `NOT_FOUND` and `NOT_COMPANION` are reused. Wording added in `messages.ts`. |
| `isAuthorOrFriendOfAuthor(viewer, moment)` | The friendship test `echoAccess` already does, extracted into one exported function in `echoes.ts` and used by `echoAccess`, `addEcho` and `setLike`. No change in its result. |
| `MomentView` / `hydrate` | Add `likedBy: PersonView[]`, newest like first, found by matching `likedByIds` against the companions already loaded. Ids that are not found are dropped. |
| `setLike(viewerId, momentId, liked)` (new, `likes.ts`) | Parse both ids. Read the Moment with `findReadableMoment`. No Moment gives `NOT_FOUND`. A viewer who is not a Companion gives `NOT_COMPANION`. When `liked` is true and the viewer is not the author or a friend of the author, `CANNOT_LIKE`. Then `consumeRate(likeKey(viewer), THROTTLE.likesMax)`, then `findOneAndUpdate` with `$addToSet` or `$pull` and `returnDocument: "after"`. Returns `{ liked, likedBy }`: the stored document goes through `hydrate` so the ids become names, and the order is `likedByIds` reversed (`$addToSet` appends, so the newest like is last). The rate allowance is spent by every call that passes the access checks, including one that changes nothing. |
| `listHearth`, `listMentionedIn` | Take an optional `pageSize` (default `LIMITS.hearthPageSize`, 20 as today). The feed passes `LIMITS.feedPageSize` (10). Cursors do not change. `listMentionedIn` pages by Echo rows, not Moments, so a page can hold fewer Moments. |
| `listMentionedCards` (`src/lib/hearth.ts`) | Replaced by `listMentionedPosts`, which keeps the same filter (drop Moments the viewer is a Companion of), the same retry loop of up to 5 pages, and the repeat drop, and returns `FeedPost`s. |
| `describePosts(viewerId, moments)` (new, `feed.ts`) | For one page of `MomentView`s returns `FeedPostData[]`: `{ moment, relation, echoCount, echoFull, latestEchoes }`. `relation` is `"friend"` (Companion who is the author or a friend of the author), `"former_friend"` (Companion who is not) or `"reader"` (not a Companion). It uses one `acceptedFriendsAmong(viewer, authorIds)` for the page, one `Echo.aggregate` grouped by `momentId` for the counts, and for each Moment one `Echo.find({ momentId })` sorted newest first with limit 2 (on the `{momentId, createdAt, _id}` index), then one author name lookup. `echoFull` is `echoCount >= LIMITS.echoesPerMomentMax`. |
| `latestEchoPreview(momentId)` (new, `feed.ts`) | `{ echoCount, latestEchoes }` for one Moment, used by `addEchoAction` after a successful share. |

`EchoPreview` is `{ id, author: { id, displayName }, text, createdAt }` (createdAt as an ISO string).

**Server Actions** (`src/app/actions`, the viewer always from the session, each answers a signed out person with `{status:"signed_out"}` and never redirects):

| Action | Inputs | Result | Auth | Key errors |
|---|---|---|---|---|
| `setLikeAction` (`likes.ts`) | `momentId`, `liked: boolean` | `{status:"ok", liked, likedBy}` or `{status:"error", message}` | signed in, AC-5 | not found (Moment gone), not allowed, throttled, generic failure |
| `prepareEchoAction` (`echoes.ts`) | `momentId` | `{status:"ok", echoId, people}` or `{status:"error", message}` | signed in, `echoAccess` is `"can_add"` | not allowed, full, not found |
| `addEchoAction` (`echoes.ts`, from 0009) | unchanged | the `ok` result also carries `preview` (`echoCount`, `latestEchoes`) from `latestEchoPreview`; `nextId` may be `null` (see AC-15) | unchanged | unchanged, except "not found" now answers `{status:"gone"}` |
| `loadMoreHearthAction` | `cursor` | `{status:"ok", posts, nextCursor}` (now `FeedPost` items, 10 per page) or `{status:"error", message}` | signed in | a bad cursor answers the error, never a throw |
| `loadMoreMentionedAction` | `cursor` | the same shape, for the mentioned section (10 per page) | signed in | as above |

`setLikeAction`, `prepareEchoAction` and `addEchoAction` answer `{status:"gone"}` when the data layer says `NOT_FOUND`, and the post then shows `momentGone` and disables its buttons. `prepareEchoAction` runs `echoAccess` first, then `reserveEchoId` and `listMentionable` together, and returns `people` as `{ id, displayName, username }[]`. After `setLikeAction` and `addEchoAction` succeed, `revalidatePath` refreshes the Moment page and the Hearth for the next navigation, as 0009 does.

**`FeedPost`** (plain values only, built in `src/lib/hearth.ts` from `FeedPostData`, replacing `HearthCard`): `id`, `title`, `eventDate`, `place`, `story`, `href`, `author { id, displayName }`, `photos[] { id, url | null, width, height }` (the first photo signed with `signedPhotoUrl(key)`, the rest with `signedPhotoUrl(thumbKey)`; width and height come from the stored Keepsake; one that fails to sign is `null` and shows the placeholder), `likedBy[]`, `viewerLiked`, `relation`, `echoCount`, `echoFull`, `latestEchoes[]`. Signing happens after the access checks, as today.

**Screens and components**
- **Top bar** (`src/components/shell`): `AppShell` drops the `<aside>` and the sidebar width. A new `TopBar` holds the wordmark and, from 768px, `NavLinks` in a new `top` variant (replacing `side`) plus a New Moment button. `NavLinks` keeps the `tab` variant and the badges. The `--sidebar-width` token and its use are removed, and `nav.test.tsx` and `tokens.test.ts` are updated. The top bar is sticky, uses the existing material style and clears the iPhone top safe area.
- **`PageContainer`** gets a narrow `feed` width (a single column of about 40rem) used by the Hearth and the Moment page.
- **`Post`** (`src/components/post`): server friendly pieces `PostHeader`, `PostCaption`, and client pieces `PostCarousel` (scroll snap, previous and next, counter, double tap), `PostActions` (heart, Echo button, counts, the optimistic state), `LikedBy` (the line and its dialog, using the existing `Dialog`) and `EchoPreviewList`. A `variant` of `"feed"` or `"page"` changes only the caption length, the photo expand button and where the "View all" link points.
- **`EchoComposer`** (`src/components/echoes`, replaces `EchoBox` and the mention row): the field, count, chips, `@` list (a combobox with a listbox), Share, the banners, the leave guard and the signed out banner. It takes `variant: "inline" | "sticky"`, `onAdded(preview)` and the Moment's author name. It asks for its id and people with `prepareEchoAction` the first time the field is focused. The shared pieces of `MentionPicker` (filter, chip list) are reused, not copied.
- **Hearth page** (`/`): the first 10 posts come from `listHearth` with `pageSize`, run through `describePosts` and `toFeedPosts`. `FeedList` (replaces `HearthList`) renders `Post`s, loads more with an `IntersectionObserver` on a sentinel, and swaps a post's counts and Echoes when its composer reports `onAdded`. The "You were mentioned in" section uses the same `Post` and a "Show more" button.
- **Moment page**: `getMoment` (now with `likedBy`) feeds one `Post` (variant `"page"`), then `EchoesSection` without the box, then "Who was there", then Delete Moment. The `relation`, `echoCount` and `echoFull` come from running `describePosts` on this one Moment, so the page does not repeat the reads `echoAccess` makes on top of `getMoment`. The sticky `EchoComposer` is shown only when `relation` is `"friend"` and `echoFull` is false.
- `MomentCard` is not used by the Hearth any more but stays in the UI kit and the styleguide.

**Messages** (all in `src/lib/messages.ts`, none shown raw from an error): like failed ("We could not save your like. Please try again."), like throttled (AC-10), like not allowed ("You can only like Moments while you are friends with <author name>."), signed out for a like ("Your session ended. Sign in again, then tap the heart again."), Moment gone ("This Moment is no longer available."), composer not ready ("Getting ready..."), prepare failed ("We could not get the Echo box ready. Please try again."), feed loading ("Loading more Moments"), feed end ("You are all caught up"), feed load failed (existing generic message with "Try again"), likers dialog title ("Liked by"), former friend line (AC-12). The 0009 messages are reused for everything about Echoes.

**Value sourcing**:

| Action or screen | Value produced / displayed | Source |
|---|---|---|
| Post header | author name, avatar | `moment.companions` entry whose id equals `moment.authorId` ("You" when it equals the session user) |
| Post header | event date, place | `moment.eventDate` and `moment.place`, formatted with `formatEventDate`. The server never works out a day |
| Carousel | each photo link | `signedPhotoUrl(keepsake.thumbKey)` for each of `moment.keepsakes`, in saved order |
| Carousel | "2 of 5" | the visible slide index in the browser, and `photos.length` |
| Heart | pressed or not | `likedBy` includes the session user id |
| Heart | whether it is shown and enabled | `relation`: `"friend"` shows and enables; `"former_friend"` shows it enabled only when `viewerLiked`, otherwise disabled with the former friend line; `"reader"` hides it |
| Counts | likes | length of `likedBy` |
| Counts | Echoes | `echoCount` from `describePosts` (a grouped count), or `moment.echoes.length` on the Moment page |
| Liked by | names, order | `moment.likedBy` (from `likedByIds` matched to `companions`), viewer first, then newest first |
| Liked by dialog | everyone | the same list, no cut |
| Latest Echoes | author, words | `latestEchoes` from `describePosts`; the newest two, older first |
| "View all N Echoes" | N and shown when | `echoCount`, shown when above `LIMITS.feedEchoPreview` |
| Echo field | shown, former friend line, full line | `relation` and `echoFull` |
| Echo field | first Echo id and people to mention | `prepareEchoAction` on first focus (`reserveEchoId`, `listMentionable`) |
| Echo field | next Echo id after a share | `nextId` from `addEchoAction`, as in 0009 |
| Echo field | updated count and latest two | `preview` returned by `addEchoAction` |
| Echo field | remaining characters | text length against `LIMITS.echoTextMax` (2000) |
| Mention list | cap and notice text | `LIMITS.mentionsMax` (10) and the fixed line in AC-14 |
| Like request | desired state | the `liked` input, set from the heart or the double tap |
| Like request | window and count | `THROTTLE.windowMs` (15 minutes), `THROTTLE.likesMax` (60) |
| Feed | next page | `nextCursor` from `listHearth` (10 per page) |
| Former friend line | author name | `post.author.displayName` |
| Top bar | Circle badge | existing `NavBadges` (spec 0005) |
| Sticky bar position | space for the phone tab bar | the shell: the tab bar is the last item of the column and the bar sticks above it |

**Key invariants**:
- Every id in `likedByIds` is a Companion, once, and there are at most 30.
- A like can only be added by the author or an accepted friend of the author who is a Companion. It can be removed by any Companion.
- A repeat of the same wanted state never changes the list a second time.
- Only people who can already read a Moment ever receive its post, its likers' names or its Echo previews. Likes never widen who may read.
- The like rate allowance is spent only after the access checks pass.
- Photo links are signed only after the access check, and are never stored.

**Security model**: reading is unchanged (a Companion or a mentioned person, else "not found"). Liking needs AC-5. Unliking needs being a Companion. The viewer is always the session user, and ids from the browser are parsed with `parseObjectId`. The post shows names only to people who could already read the Moment's Companions list. This is private family content with no regulated data. Nothing about likes is logged, and no password or token is ever logged.

**Configuration required**: none. No new environment variables. No new index, so `pnpm db:indexes` is not needed.

**Critical test scenarios** (each maps to an acceptance criterion):
- Happy path: a friend of the author likes from the feed, sees the heart fill, the name and count, reloads and still sees it, unlikes, verifies **AC-5**, **AC-6**, **AC-8**, **AC-9**.
- Idempotent: two like requests for the same state leave one id in the list, verifies **AC-6**, **AC-19**.
- Double tap: likes and never unlikes, nothing happens for a reader, verifies **AC-7**.
- Auth: a former friend cannot like but can unlike an old like, a mentioned reader gets `NOT_COMPANION`, a stranger and a missing id get `NOT_FOUND`, the author can like their own Moment, verifies **AC-5**, **AC-17**.
- Failure: the 61st like action in 15 minutes is refused and the heart returns, a deleted Moment gives the "no longer available" line, a server error rolls back the heart, verifies **AC-6**, **AC-10**, **AC-18**.
- Feed: 25 Moments load 10 at a time with no repeats, a failure shows "Try again" and does not loop, the end shows "You are all caught up", verifies **AC-2**.
- Post: the latest two Echoes are the newest two, older first, and "View all" shows only above two, a Moment with no photo shows the placeholder, one photo shows no carousel controls, verifies **AC-3**, **AC-4**, **AC-11**.
- Composer: nothing is requested until focus, Share is disabled until ready and until there are words, "@" opens the list, a chosen person becomes a chip and the typed text is removed, a double share makes one Echo, the post's count and latest two update, the leave guard asks only with unsent content, verifies **AC-12** to **AC-15**.
- Moment page: the same post, the thread, the sticky bar for a friend and none for a reader or a former friend, verifies **AC-16**, **AC-17**.
- Data: an older Moment with no `likedByIds` reads as no likes, deleting a Moment removes its likes, verifies **AC-19**.
- Layout: the top bar at 360, 768 and 1280, the Circle badge, keyboard use of the carousel and the dialog, verifies **AC-1**, **AC-20**.

## Build plan

Approach: **Skateboard** (project default in `AGENTS.md`). The thinnest usable whole is a feed post with a working heart and the latest Echoes on the Hearth, then the quick Echo field, then the Moment page and the top bar. Each task is shippable on its own.

1. [x] Data: `Moment.likedByIds`, `LIMITS.feedPageSize` and `feedEchoPreview`, `THROTTLE.likesMax`, `likeKey`, `CANNOT_LIKE` and its message, extract `isAuthorOrFriendOfAuthor`, `likedBy` in `hydrate`, `setLike`, with tests on in memory MongoDB (including an older Moment with no field), satisfies **AC-5**, **AC-10**, **AC-19**
2. [x] Data: `describePosts`, `latestEchoPreview`, the optional `pageSize` on `listHearth` and `listMentionedIn`, with tests, satisfies **AC-2**, **AC-3**, **AC-11**, **AC-17**
3. [x] Actions: `setLikeAction`, `prepareEchoAction`, `preview` on `addEchoAction`, the new post shape for `loadMoreHearthAction` and `loadMoreMentionedAction`, `toFeedPosts` in `src/lib/hearth.ts`, the messages, satisfies **AC-6**, **AC-10**, **AC-13**, **AC-15**
4. [x] Post and feed, read only first: `Post` with header, carousel, counts, Liked by, caption and latest Echoes, `FeedList` with infinite scroll and the end line, the Hearth page on the narrow `feed` width, and the mentioned section as read only posts, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-9**, **AC-11**, **AC-17**
5. [x] Likes in the UI: the heart with the optimistic state and rollback, double tap and its heart shape, the "Liked by" line and its dialog, the former friend line, satisfies **AC-6**, **AC-7**, **AC-8**, **AC-12**, **AC-18**
6. [x] `EchoComposer` in the feed: first focus preparation, the grown field, the `@` list and chips, Share, the post update from `preview`, the leave guard and the signed out banner, satisfies **AC-12**, **AC-13**, **AC-14**, **AC-15**
7. [x] Moment page: the `Post` (page variant), the thread without the old box, the sticky composer, the photo expand button, removing `EchoBox` and the sidebar style layout, satisfies **AC-16**, **AC-17**
8. [x] Top bar: `TopBar`, the `top` variant of `NavLinks`, removing the sidebar and its token, updating the nav and token tests, satisfies **AC-1**
9. [ ] Tests for the criteria above (post, carousel, heart, composer, feed, top bar, actions), checks at 360, 768 and 1280 and a keyboard pass, satisfies **AC-20** and the rest

## Consequences

**Positive**:
- The Hearth and the Moment page become one familiar kind of post, and the family can like and answer in one step.
- No new collection, index or environment variable. A like is one atomic write.
- The Echo rules stay in one composer and one data layer.
- Likes are safe to retry, so a flaky phone connection cannot double count.

**Negative / tradeoffs**:
- Each feed page reads much more than the card grid did (photos signed for every slide, a count and latest two Echoes per post). 10 posts per page keeps it bounded, and it should be measured once real Moments exist.
- Spec 0009's Moment page work is partly replaced (the large box and mention row), so its UI tests and acceptance criteria 2 and 5 need to be reconciled.
- Going back from a Moment to the Hearth starts the feed from the first page again, so the scroll position can be lost.
- Likes cannot be asked "what did this person like", and cannot move to Echoes without a new design.
- A former friend keeps their old like, and it keeps showing, until they remove it.
- The scope's "family album, not a social feed" wording no longer matches the product.

**Neutral**:
- Echoes and likes show on refresh, not live, as the scope says.
- Like notifications are added by spec [0011](0011-notifications-inbox.md), not by this spec.
- Like rate limits use the same `consumeRate` collection as the other limits (one row per like request).
- The "100 Echoes" line uses the fixed number, and the real count can pass 100 by a few when people share at the same instant (spec 0009 AC-12).
- `MomentCard` stays in the UI kit but the Hearth no longer uses it.
- `pnpm db:indexes` does not need to be run.

## Follow-up

- [ ] Run `/sync` after the build: bring spec 0009's Moment page text (AC-2, AC-5) and spec 0004's "family album, not a social feed" wording in line with this spec.
- [x] Decided in spec [0011](0011-notifications-inbox.md): a like notifies the author once per liker per Moment, and unlike or like again adds nothing.
- [ ] Measure the first feed page once real Moments exist. If it is slow, sign only the first photo up front and the rest on demand.
- [ ] Consider keeping the feed's scroll position when coming back from a Moment.
- [ ] Likes on Echoes are out of scope here and would need their own design.
- [ ] The root `AGENTS.md` has no `## Agent skills` list, so the skills named in Decision are not recorded there. `/sync` can add them.
