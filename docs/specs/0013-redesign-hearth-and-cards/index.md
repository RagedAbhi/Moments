# 0013. Redesign the Hearth and the Moment cards

**Date**: 2026-11-13
**Status**: In Progress

## Summary

The Hearth becomes the centrepiece: a calm, photo first column of posts grouped under Today, Yesterday, This week and month headings, with a small On This Day strip above it. Each post is reshaped (a compact author line, a clearer title and caption, a refined like, an Echo count that opens an Echo panel, and an options menu), and opening a Moment now morphs the lead photo into the Moment page. Nothing about who sees what, the order of the feed, or the data model changes. It builds on the tokens and parts from spec 0012.

## Requirements

**User stories**:
- As a family member, I want the photos to lead and the page to feel calm, so that opening the Hearth is a pleasure.
- As someone scrolling, I want to see when things were shared (Today, Yesterday, This week, a month), so that I keep my place.
- As someone who wants to reply, I want to see and add Echoes from the card without leaving the Hearth, so that talking about a Moment is quick.
- As someone who shared a Moment, I want an options menu on my post with Open, Copy link and Delete, so that the common actions are one tap away.
- As a family member, I want to be reminded of Moments from this day in earlier years, so that memories come back to me.

**Acceptance criteria** (the contract, each independently checkable):
- **AC-1**: The Hearth page shows, in this order: the header, the On This Day strip (only when it has Moments), the "You were mentioned in" section (only when it has Moments), then the feed. The column stays at the `feed` width (43rem) and is centred. Nothing sits beside it at any screen width.
- **AC-2**: A feed post shows, in this order: the header (36px `Avatar`, author name, the "with" line, the event date and place in muted text, and the options menu), the photo frame, the actions row, the "Liked by" line, the caption, up to two Echo previews (as today), and an "Add an Echo" row for people who may add. The inline Echo field is removed from the feed post.
- **AC-3**: The photo frame takes the first photo's shape, kept between 4:5 (tall limit) and 16:9 (wide limit). With no usable size the frame is 4:3. This replaces the 1.91:1 upper limit in spec 0010 AC-4. The carousel, counter, buttons and double tap like keep working as in spec 0010 AC-7.
- **AC-4**: The caption shows the title as a link to the Moment in Fraunces at weight 500 (as spec 0012 AC-3 requires for Moment titles). In the feed the story is cut to 2 lines, with a "more" link when it is longer than 120 characters or has more than 2 lines (a simple rule, not a measurement, so it can be slightly early or late on some widths). On the Moment page the story shows in full.
- **AC-5**: Under the author name a "with" line names the other Companions (everyone except the author). The viewer comes first as "you" when the viewer is one of them, then names follow up to a total of two names, then "and N others" for the rest ("1 other" when one remains). Examples: no one else, no line; "with you"; "with you and Maya"; "with you, Maya and 1 other"; "with you, Maya and 4 others". The line is text only and opens nothing. It is written in lowercase ("with you"), comes from `withLine(companions, viewerId)` in `src/lib/with-line.ts`, and shows on feed posts and mentions posts, never on the Moment page post. When the viewer is the author, "you" is not listed and the line names the other Companions.
- **AC-6**: The options menu uses `DropdownMenu` from spec 0012, opened from a 44px icon button named "More options for {title}". Items: **Open Moment**, **Copy link**, and **Delete Moment** (shown only to the Moment's author, in the danger style). Open Moment is a `DropdownItem` link to `post.href` (a normal navigation), and the menu's `fallbackHref` is `post.href`. Copy link copies the full address of the Moment page with `navigator.clipboard`, falling back to `document.execCommand("copy")` when the clipboard API is missing, and shows the existing toast with two new `MESSAGES` entries: "Link copied", or "Could not copy the link" if both fail. Delete Moment opens the existing delete confirm Dialog (split out of `DeleteMoment`) with its current wording and outcome; on success `FeedList` removes the post through an `onDeleted` callback and the Dialog closes, and the action's redirect to `/?deleted=1` stays as the fallback. The menu shows on feed posts only, not on the Moment page, which already has its own Delete. Focus returns to the menu trigger when a menu item opens a Dialog (an explicit return target is passed to `Dialog`).
- **AC-7**: The like is an outline heart that fills with a short pop (about 200ms) when liked, with the count beside it. All behavior stays as in spec 0010 AC-6, AC-9 and AC-11: no heart for a reader, a former friend sees a heart only while their old like stands, double tap on the photo likes and never unlikes, the update shows at once and rolls back on failure. The pop is a `heart-pop` keyframe in `globals.css`, plays only when the state goes from not liked to liked (a double tap on an already liked post does not replay it), and is off under reduced motion.
- **AC-8**: In the feed the Echo icon and the Echo count (for example "3 Echoes") are one 44px tall control each and both open the Echo panel. On the Moment page they keep today's behavior (the Echo icon links to the thread, the sticky field stays).
- **AC-9**: The Echo panel is a `Dialog` (centred on desktop, bottom sheet on phones, from spec 0012) titled "Echoes". It loads the thread when opened and lists each Echo with a 28px `Avatar`, the name, the time (`LocalDate`) and the text, oldest first. Echo text shows as plain text (no mention chips). An Echo that has photos shows a line "N photos, open the Moment to see them". While loading, the panel shows three skeleton rows. Below the thread it shows the existing `EchoComposer` (inline variant) when the viewer is a friend of the author and the Moment is not full; otherwise it shows the same notice lines as the feed does today (former friend line, Echoes full line) and nothing for a reader. "Full" is recomputed after each add from the count the composer returns (at or above `LIMITS.echoesPerMomentMax`), not read once from the card. Opening from "Add an Echo" focuses the field, after the dialog has opened. Adding an Echo reloads the thread and updates the card's count and previews. A failed load shows a danger `Banner` with `MESSAGES.generic` and "Try again". A Moment that no longer exists shows `MESSAGES.momentGone` and the card sets its `gone` state, as a failed like does. Errors inside the panel are `Banner`s, never toasts. One shared `EchoPanel` lives in `FeedList` and stays mounted, so a half typed Echo survives closing the panel (the existing leave guard only covers leaving the page). Closing returns focus to the control that opened it (an explicit return target is passed to `Dialog`).
- **AC-10**: In the main feed, posts are grouped under headings by when they were shared (`sharedAt`, the Moment's creation time), using the viewer's own calendar days in their browser: **Today**, **Yesterday**, **This week** (2 to 6 days ago), then one heading per month ("October" in the current year, "October 2025" in earlier years). "This week" is exactly 2 to 6 local calendar days ago, so a post 7 or more days old gets its month heading. Day boundaries are local midnight. `groupLabel(sharedAt, now)` takes `now` as an argument so it can be tested. Headings are level 2, light, with a solid `bg-background`, and stick under the top bar at `calc(3.5rem + env(safe-area-inset-top))` on phones and `calc(4rem + env(safe-area-inset-top))` from 768px, with a z-index below the top bar. A later heading slides over an earlier one rather than pushing it. Order stays newest shared first, a label never repeats back to back, and a page loaded by scrolling continues the last group. Until the page has loaded in the browser (a mounted flag from `useSyncExternalStore`, never `new Date()` during render) the feed shows without headings, then headings appear as extra list items with their own keys, so no post remounts. The mentions section is not grouped, and the old "Your Moments" heading is removed.
- **AC-11**: The On This Day strip loads in the browser after the page shows, using the viewer's local month, day and year. It shows Moments the viewer is a Companion in whose event date is a full date (`YYYY-MM-DD`) with today's month and day in an earlier year, latest year first, at most 8. Year only and month only dates never match. Each tile is a 7rem wide link showing the first photo's thumbnail at 4:5 (or `PhotoPlaceholder` at the same shape), the year only, and the title cut to 2 lines; its accessible name is "{title}, {year}". The strip is a section headed "On this day" and scrolls sideways inside its own box only. With no matches, or if the load fails, nothing shows and no message appears.
- **AC-12**: Opening a Moment from the feed (the title, the date line or "more"; the photo itself stays a double tap like target and is not a link) morphs the lead photo into the Moment page's photo with the browser's view transition, using `share="morph" default="none"` on both frames. The Moment page loads behind a loading screen, so where the browser cannot pair the two photos it plays a short fade instead. Both pages sign the first photo with the same link so the image does not reload mid morph. Where view transitions are missing, or under reduced motion, the page changes normally.
- **AC-13**: While the Hearth loads it shows two card shaped skeletons (a 36px header row, a 4:3 photo block and three text lines). The empty Hearth, the "Try again" banner on a failed page load, the mentions behavior and the "You reached the end" line keep their current wording and behavior. The mentions heading becomes a compact `h3` style heading.
- **AC-14**: `MomentCard` (the compact card) is restyled to match: serif title, muted date line using the shared event date helper (so a year only or month only date reads correctly), no gradient, hover uses `--elevation-1`, one link over the whole card. Its unused `featured` variant is removed.
- **AC-15**: Nothing else changes: no database change, no new index, no route change, feed order and paging, the mentions rules, like and Echo rules, and the Moment page content stay as in specs 0009, 0010 and 0011. Existing tests pass, with the ones tied to the removed inline field, the 3 line caption and the 1.91 ratio updated.
- **AC-16**: The Hearth and the Moment page work at 1440, 1280, 1024, 768, 430, 390 and 375px wide in both themes with no sideways page scroll, stay usable at 200% text zoom, every control is at least 44px, and the menu, the Echo panel and the strip work with the keyboard alone.
- **AC-17**: `/styleguide` shows the restyled `MomentCard`, an On This Day tile, a group heading and the card header with its menu, in both themes.

## Decision

**Chosen option**: Option 1: Reshape the existing `Post` in place and add small new parts

Keep `Post`, `FeedList` and the data flow from spec 0010, restyle and reorder the post, and add four small parts: `PostMenu`, `EchoPanel`, `OnThisDay` and date group headings. The Hearth stays one feed with one cursor.

**Implementation skills**: `tailwind-css-patterns` (`.agents/skills/tailwind-css-patterns/`) · `vercel-composition-patterns` (`.agents/skills/vercel-composition-patterns/`)

Follow the Next 16 docs in `node_modules/next/dist/docs/` (the view transitions guide at `01-app/02-guides/view-transitions.md`) before writing code.

### Decisions made with you

- **Design source**: the existing UI and spec 0012. No outside design file.
- **Two cards**: keep `Post` (the Hearth card) and `MomentCard` (the compact card), restyle both.
- **Date groups**: by when it was shared, computed in the browser.
- **On This Day**: same month and day in earlier years, by event date, full dates only, loaded in the browser.
- **Options menu**: Open Moment, Copy link, Delete Moment (author only). No Edit.
- **Echo panel**: a `Dialog` (sheet on phones).
- **Photo shape**: the photo's own ratio between 4:5 and 16:9.
- **Open motion**: browser view transition on the lead photo.
- **Side space**: none, the feed is centred.
- **Strip look**: one row of small photo tiles with the year, scrolling inside its own box.
- **Mentions**: stay above the feed, same card, compact heading.
- **Caption order**: actions row, then Liked by, then title and a 2 line story.
- **Feed order**: newest shared first with no extra friends first ordering.
- **Companions**: a quiet "with" line.
- **Like and Echo**: outline heart with a pop, the Echo count opens the panel, Liked by stays a text line.
- **States**: skeleton cards, a quiet strip on error.

Decisions I made for you (change them if you disagree):
- **The feed card has no inline Echo field.** Typing moves into the Echo panel, reached from the "Add an Echo" row, the Echo icon or the count. This keeps cards short and gives one place to write. Runner up: keep the inline field and add the panel for reading only.
- **One shared panel in the feed**, kept mounted, instead of one panel per post. Fewer dialogs on the page and a half typed Echo is not lost when the panel closes. Runner up: mount a panel per post only while open, which drops drafts.
- **The panel is read and add only.** Deleting an Echo stays on the Moment page. Runner up: delete in the panel, which needs the delete rules and focus handling inside a dialog.
- **Echo photos are not shown in the panel**, only a line pointing to the Moment page.
- **The `Dialog` is reused as is.** Swipe to dismiss on phones stays with feature 18.
- **Sticky group headings** use plain CSS `position: sticky`, in the same list as the posts, so nothing remounts.

## Feature design

**Data model sketch**: none. No database change and no new index. The existing index on `companionIds` and `eventSortKey` serves On This Day. Two fields are added to the `FeedPost` view type in `src/lib/hearth.ts`, both computed from data already read:
- `sharedAt: string` (the Moment's `createdAt` as an ISO string)
- `companions: { id: string; displayName: string }[]` (the Moment's Companions except the author)

**State transitions**: none new. Panel: closed, loading, ready, failed. Strip: not loaded, hidden (empty or failed), shown.

**API surface** (two new Server Actions, both read only, same sign in pattern as `loadMoreHearthAction`):
| Action | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `loadOnThisDayAction` (`src/app/actions/hearth.ts`) | POST | `month` 1 to 12, `day` 1 to 31, `year` 1900 to 2200 (all integers, from the browser) | `{ status: "ok", tiles: { id, title, year, photoUrl: string or null }[] }` | signed in | `signed_out` status; bad input returns `ok` with no tiles |
| `loadEchoThreadAction` (`src/app/actions/echoes.ts`) | POST | `momentId: string` | `{ status: "ok", echoes: { id, author: {id, displayName}, text, createdAt: ISO, photoCount }[] }` | signed in, must be able to read the Moment | `signed_out`, `gone` (not found or no access), `error` |

New data function: `listOnThisDay(viewerId, { month, day, year })` in `src/lib/data/moments.ts`.

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Group headings | which label a post gets | `FeedPost.sharedAt` (`Moment.createdAt`) compared with the browser's `new Date()` in the browser's time zone, by `groupLabel` in `src/lib/feed-groups.ts` |
| Group headings | "current year" for month headings | the browser's `new Date()` |
| On This Day | today's month, day, year | the browser's local date, sent as the action's inputs |
| On This Day | which Moments match | Moments with `companionIds` containing the viewer and `eventDate` in the list of exact `YYYY-MM-DD` strings (zero padded, built from the validated integer month and day, one per earlier year from 1900 up to the sent year minus one); sorted `eventSortKey` descending; limit 8. A lean read (title, event date, first Keepsake `thumbKey`), not `hydrate`. Scans only the viewer's own Moments, which is fine at family scale |
| On This Day | tile photo | the first Keepsake's `thumbKey`, signed with `signedPhotoUrl` (null on a signing failure, the placeholder shows) |
| On This Day | tile year | the first 4 characters of `eventDate` |
| "with" line | names | `FeedPost.companions`, the viewer's id for "you" |
| Options menu | whether Delete shows | `post.author.id === viewer.id` (the server re checks in `deleteMoment`) |
| Copy link | the address | `window.location.origin + post.href` |
| Echo panel | the thread | `getMoment(viewer.id, momentId).echoes` (access rules in the data layer) |
| Echo panel | which footer (field or a notice) | `post.relation` on the card, and "full" from `post.echoFull` at open then from the `echoCount` the composer returns after each add, against `LIMITS.echoesPerMomentMax` |
| Echo panel | error and gone text | `MESSAGES.generic` and `MESSAGES.momentGone` |
| Copy link | toast text | two new `MESSAGES` entries ("Link copied", "Could not copy the link") |
| Like pop | when it plays | the `liked` state from `useLike` going from false to true |
| Photo frame | ratio | the first photo's `width` and `height` (`frameRatio`) |
| View transition | the shared name | `moment-photo-{post.id}` on both the feed frame and the Moment page frame |

**Key invariants**:
- Feed order is newest shared first. Grouping never reorders and never changes the cursor.
- Heading and strip work happen in the browser only. The server sends no time zone dependent text.
- Posts are not remounted when headings appear (headings are sibling list items with their own keys).
- The strip never blocks or breaks the feed: any failure shows nothing.
- Components use token classes only. No gradient, blur or glow on a surface (spec 0012).
- Photos stay private: signed storage URLs only.

**Security model**: no new data or permissions.
- `loadOnThisDayAction` takes the viewer from the session and only reads Moments the viewer is a Companion in, so it exposes nothing the Hearth does not already show. Inputs are checked as integers in range with Zod.
- `loadEchoThreadAction` reuses `getMoment`, so the same access rule as the Moment page applies (a stranger or a former friend who was never a Companion gets `gone`). Echo text is never logged.
- Copy link copies an address that needs a session to open. Delete stays author only, checked on the server.
- No compliance scope beyond the private photo rule.

**Configuration required**: none.

**Edge cases**:
- Clock skew: a `sharedAt` slightly in the future counts as Today.
- Posts shared across midnight in the viewer's zone land in the right group, since the browser decides.
- A year only or month only event date never appears in the strip. A Moment without photos shows the placeholder tile.
- A leap day (29 February) matches only on 29 February.
- The strip is empty or the action fails: nothing shows, no layout reserved.
- A signed out session during the strip or panel load: the strip hides, the panel redirects to sign in like the feed's load more.
- Echo panel opened for a Moment deleted meanwhile: the gone message, no field.
- Echo panel while an Echo is being typed and the Dialog closes: the existing leave guard behavior of `EchoComposer` applies.
- Copy link in a browser without clipboard access: the failure toast.
- Long titles and names truncate (`line-clamp`, `truncate`) and never widen the column.
- JavaScript off: posts show without headings, links work, the menu and panel need JavaScript (the Echo icon still has the thread link as its fallback on the Moment page).
- Reduced motion: the heart pop, the view transition and smooth scrolling in the carousel are off.
- 200% zoom: the column and the strip follow the narrower layout rules, the strip scrolls inside its box.

**Critical test scenarios** (each maps to an acceptance criterion):
- `groupLabel` returns Today, Yesterday, This week, "October" and "October 2025" for the right gaps, and Today for a future time, verifies **AC-10**.
- Feed with posts across groups: headings appear after mount, never repeat, and the posts keep their identity (same DOM nodes), verifies **AC-10**.
- `listOnThisDay`: a full date on today's month and day in an earlier year matches, this year's does not, `2023` and `2023-05` never match, 29 February only on a leap day, a non Companion's Moment never returns, limit 8 and newest year first, verifies **AC-11**.
- `loadOnThisDayAction`: signed out status, bad inputs return no tiles, a signing failure gives a null photo, verifies **AC-11**.
- Strip renders tiles with "{title}, {year}" names and renders nothing for empty or failed loads, verifies **AC-11**, **AC-13**.
- `Post` feed variant: order of header, photo, actions, Liked by, caption, previews, add row, no inline field, verifies **AC-2**.
- Frame ratio clamps to 4:5 and 16:9, verifies **AC-3**.
- Caption cuts at 2 lines with a "more" link on long stories, full on the page variant, verifies **AC-4**.
- "with" line for 0, 1, 2 and 5 other Companions, viewer first as "you", verifies **AC-5**.
- Options menu items per author and non author, Copy link success and failure toasts, Delete opens the confirm Dialog, no menu on the page variant, verifies **AC-6**.
- Like: aria pressed and the pop class on like, none for a reader, heart only for a former friend with a standing like, verifies **AC-7**.
- Echo icon and count open the panel in the feed, keep the thread link on the page variant, verifies **AC-8**.
- Panel: loads the thread, shows the field or the right notice, adds an Echo and reloads, shows Try again on failure and the gone message for a missing Moment, focus returns, verifies **AC-9**.
- `loadEchoThreadAction` returns `gone` for a stranger and a former friend who was not a Companion, verifies **AC-9**.
- Both frames carry the same view transition name, verifies **AC-12**.
- Skeleton, empty Hearth, Try again and end of feed lines unchanged, verifies **AC-13**.
- `MomentCard` shows a year only date correctly and has no gradient class, verifies **AC-14**.
- Existing Hearth, feed, post, Echo and like tests pass after the named updates, verifies **AC-15**.
- Visual walk of the Hearth and the Moment page at the seven widths in both themes, verifies **AC-1**, **AC-16**, **AC-17**.

## Build plan

Approach is Skateboard (the project default): first the thinnest usable whole (the reshaped post on the existing feed), then grow it with the new pieces one at a time.

1. (built) Data: add `sharedAt` and `companions` to `FeedPost` and `toFeedPosts`; add `listOnThisDay` in `src/lib/data/moments.ts` with tests on the in memory MongoDB; satisfies **AC-10**, **AC-11**, **AC-5**.
2. (built) Pure helpers: `src/lib/feed-groups.ts` (`groupLabel`) and the "with" line helper, each with tests; satisfies **AC-10**, **AC-5**.
3. (built) Reshape `Post`: header with the "with" line, photo frame limits (`frameRatio` 4:5 to 16:9), caption (serif title, 2 line story and "more"), actions row with the outline heart and pop, "Add an Echo" row, remove the inline field from the feed variant; update the tests this breaks (`post.test.tsx` inline form and the Echo link for a non adder, the 1.91 ratio, the 3 line and 180 character caption cases; `post-actions` `canAddEcho` and `onEchoPress`; the `echo-composer` inline focus cases; the `moment-card` `featured` cases); satisfies **AC-2** to **AC-5**, **AC-7**, **AC-8**.
4. (built) `PostMenu`: `DropdownMenu` with Open Moment, Copy link, Delete Moment; split the delete confirm out of `DeleteMoment` so both can use it; satisfies **AC-6**.
5. (built) `loadEchoThreadAction` and `EchoPanel`, wired to the Echo icon, the count and the "Add an Echo" row; satisfies **AC-8**, **AC-9**.
6. (built) `FeedList` grouping: browser only headings as sibling list items, sticky styles, a `grouped` prop used by the main Hearth feed only; satisfies **AC-10**.
7. (built) `loadOnThisDayAction`, `OnThisDay` strip and tile, Hearth page order, the two card skeleton and the compact mentions heading; satisfies **AC-1**, **AC-11**, **AC-13**.
8. (built) View transition: wrap the first photo frame on the feed post and on the Moment page post with the same `ViewTransition` name; reduced motion rule in `globals.css`; satisfies **AC-12**.
9. (built) `MomentCard` restyle (and remove `featured`), and the `/styleguide` additions; satisfies **AC-14**, **AC-17**.
10. (tests pass, lint, typecheck and the production build are green; the visual walk at seven widths is still to do) Run the whole test suite, then walk the Hearth and the Moment page at 1440, 1280, 1024, 768, 430, 390 and 375px in both themes and at 200% text zoom; satisfies **AC-15**, **AC-16**.

## Migration plan

**Strategy**: no migration needed. Every change is additive or a restyle, and no data, route or cookie changes.
**Phases**: steps 1 and 2 (data and helpers, nothing visible), steps 3 to 6 (the card and feed), steps 7 and 8 (the strip and motion), steps 9 and 10 (the compact card, styleguide, walk).
**Rollback**: revert the commit. Nothing was written to the database in a new shape.
**Risks**: headings appearing after load push posts down a little at first paint. The strip appearing late pushes the feed down once. A browser without view transitions just navigates normally. The inline Echo field is gone from the feed, so anyone used to typing there takes one tap more.

## Consequences

**Positive**:
- One calm, photo first Hearth that reads in time order, with a place to reply that does not lengthen the cards.
- No data model change, no new package and no new index.
- The strip, the panel and the menu are small parts that feature 18 (phone layout, swipe to dismiss) and feature 21 (motion) can build on.

**Negative / tradeoffs**:
- Group headings and the strip depend on the browser's time zone, so they appear just after load and shift content down slightly.
- Writing an Echo from the Hearth takes one extra tap (open the panel).
- Echo photos and Echo deletion are not in the panel, you go to the Moment page for them.
- View transitions animate only in newer browsers (the family's devices on iOS 17 and later are fine).

**Neutral**:
- Spec 0010 is partly superseded: AC-3 (3 line caption becomes 2), AC-4 (upper ratio 1.91 becomes 16:9) and AC-12 to AC-15 for the feed (the inline field moves into the panel). Its rules for likes, Echoes access and paging stand.
- `MomentCard` is not used by any screen today (only `/styleguide`); it is kept as the compact card for later lists such as Lifeline.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Follow-up

- [ ] Add a one line "partly superseded by 0013" pointer to spec 0010 (AC-3, AC-4, the inline Echo field) once built.
- [ ] Feature 18 decides swipe to dismiss for the Echo panel sheet and the phone layout of the Hearth.
- [ ] Feature 21 decides any further motion (page fade, list entry) and whether to use Framer Motion.
- [ ] Update the scope row for feature 16 (the "friends first" line is not part of the Hearth, which is one newest shared first feed) when this is built.
- [ ] Update `src/components/ui/AGENTS.md` and add a note for `src/components/post` once built (the menu, the panel, the strip, grouping in the browser).
- [ ] Decide later whether Echo deletion and Echo photos belong in the panel, if the Moment page trip feels heavy.
