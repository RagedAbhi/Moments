# 0014. Redesign the New Moment screen as one unified composer

**Date**: 2026-11-13
**Status**: In Progress

## Summary

New Moment becomes one screen instead of two steps. On the left is a photo area that works with drag and drop; on the right are the title, caption, who was there, place and date. You can write before adding photos, and a Moment with only words is fine. The title becomes optional, so a Moment now needs at least a photo, a title or a caption. Fields get a lighter look, the date row explains approximate dates in plain words, and Share stays in reach on a phone. Uploads, tagging, the sign route and the leave guard do not change. This spec partly replaces 0006 and touches how a missing title is shown in 0010, 0011 and 0013.

## Requirements

**User stories**:
- As a person sharing a memory, I want to see the photos and the words on one screen, so that I do not have to think in steps.
- As a person, I want to start typing before I add photos, so that I can capture the words while I remember them.
- As a person, I want to share a photo with no title, or only words, so that sharing is never blocked by a field I do not need.
- As a person on a desktop, I want to drag photos onto the page, so that adding many is quick.
- As a person on a phone, I want Share to always be in reach, so that I never hunt for it below a long form.
- As a person with an old memory, I want the date row to tell me I can give just a year or a month, so that I am not forced to invent a day.

**Acceptance criteria** (the contract, each independently checkable; they replace AC-2 and AC-4 of [0006](../0006-pin-a-moment/index.md) and change parts of its AC-3 and AC-23):
- **AC-1**: `/new` is one screen with no steps. The photo area and every field are on the page from the first render, and there is no "Write without photos" link. Typing a title, caption, place, date or people before adding photos works, and nothing typed is lost when photos are added or removed. At 768px and wider the photo area is the left column and the fields are the right column. Below 768px it is one column, photos first.
- **AC-2**: Share works when the Moment has at least one of: a photo, a title, a caption (each after trimming spaces). With none of the three, Share is disabled and the line beside it says "Add a photo, a title or a caption to share." The server applies the same rule when the Moment is saved: words only, a photo only, and a title only are accepted; none of the three is refused with `MESSAGES.momentEmpty` and no Moment is created. A date or tagged people alone do not count.
- **AC-3**: The title is optional. Its label reads "Title, optional", it allows up to 120 characters (more shows "Use 120 characters or fewer." and blocks Share), and an empty title is saved as an empty string. Existing Moments are untouched.
- **AC-4**: A Moment with no title is shown without inventing one. Everywhere visible text is not required, the title line is simply left out: the feed post caption (its date line and "more" still open the Moment), the On This Day tile (year only), and the Moment page (the title `h2` in `PostCaption` becomes an `sr-only` `h2` holding the label, with no link; the date line stays visible). Everywhere a name is needed, one helper `momentLabel(title, eventDate)` gives the title, or "Moment from 15 June 1998" (the saved date, written as in spec 0006 AC-6; partial dates read "Moment from June 1998" and "Moment from 1998") when the title is empty. It is used for: the post's accessible name, the photo carousel's name ("Photos of {label}"), "More options for {label}", the delete confirmation (the label keeps the quotes it has today), the On This Day tile's accessible name, the compact `MomentCard` title (the card is one link, so it shows the label as its visible title), and the Lifeline list when it is built. A notification sentence says "the Moment from 15 June 1998" where it would have said the title, and keeps "a Moment" when the title is not readable by the viewer (spec 0011 AC-5). Page metadata, emails, the Echo panel and the Echo delete dialog do not use a Moment title and need no change.
- **AC-5**: With no photos the left area shows a calm dashed drop zone with an "Add photos" button and a short line "or drop photos here" (desktop only; on touch screens only the button). The Moment can be written and shared without ever touching it.
- **AC-6**: Dropping image files onto the page adds them as photos, the same way the picker does. While a file is being dragged over the browser window, the photo area shows a highlight and the words "Drop to add photos". Files that are not images are ignored and the notice says "Only photos can be added." (a file with no type but a `.heic` or `.heif` name is treated as a photo, and fails later with its own plain message if the browser cannot read it). A drop beyond 15 photos adds up to the limit and says "You can add up to 15 photos." Dropping a file anywhere on `/new` never makes the browser leave the page, so nothing typed is lost.
- **AC-7**: With photos, the left area shows a large preview of the selected photo, a strip of small photos with an "Add photos" tile at the end, and for the selected photo Remove and (when failed) Retry. The count reads "3 of 15". The status of each photo is said in words, reordering by drag, touch hold and keyboard works as in spec 0006 AC-25, and the selected photo stays selected after a move. The separate "Add more" button is gone (the tile replaces it).
- **AC-8**: Photo preparing, direct upload, the retry, the failure messages, the 5 MB rule, who was there (search, request and tag, pending people), place, the date rules and the leave guard behave exactly as in spec 0006 (its AC-5 to AC-19, AC-24 and AC-25). The leave guard counts the same things as dirty, and now also counts the page as clean again only after a successful share.
- **AC-9**: Share stays disabled, with the reason beside it in words, in this order of priority: nothing to share (AC-2), a field over its limit, the date not read yet, a year out of range, a photo failed, photos still preparing or uploading. Share never publishes while a photo is not ready.
- **AC-10**: Share lives in a bar that sticks to the bottom of the screen at every width (`sticky bottom-0`, so it takes its own place in the page and never covers the last field; no ancestor in `app-shell` may set `overflow`, which would break it). The bar shows the reason line (when there is one) and the Share button, and has room for the safe area at the bottom of a phone (`env(safe-area-inset-bottom)`). Cancel stays in the page heading row. On phones the bottom tab bar is hidden on `/new` so the two bars do not fight for the same spot, and it comes back on every other screen. At 360px wide, with the on screen keyboard open on a real phone, the person can still reach Share by dismissing the keyboard.
- **AC-11**: While sharing, the Share button shows "Sharing…" and is busy, and every field, the photo area and Cancel are disabled so nothing changes mid share. Pressing Share twice, or repeating after a lost reply, makes one Moment (spec 0006 AC-17). On success the person lands on the Moment page with the "Moment shared" message, as today.
- **AC-12**: Errors are clear and close to what caused them. A field over its limit shows its message directly under that field, joined to it with `aria-describedby`, with an icon and words (never color alone). A server refusal for a field is shown the same way. A refusal that is not about one field (for example the empty Moment rule, a person who cannot be tagged, a lost connection) shows in a danger banner at the top of the form with `role="alert"`; the page scrolls it into view when it appears (the banner has a `scroll-margin-top` larger than the sticky top bar, so it is not hidden under it). A photo's own failure stays on that photo (spec 0006 AC-14). The signed out banner of spec 0006 AC-18 is unchanged.
- **AC-13**: `Field` and `TextArea` take `variant?: "default" | "soft"`. The composer uses `soft` for title, caption, place, the people search box and the date row. Soft means a filled surface, no visible outer border at rest, a clear 2px accent focus ring, and an error state with a danger ring plus the message of AC-12. The control's edge or fill is at least 3:1 against the page background in both themes (if the fill alone cannot reach that, the soft variant keeps a one pixel border in the strong border token), and the contrast test from spec 0012 covers it. The default variant is not changed, so sign in, sign up, Circle and Settings look as they do today.
- **AC-14**: The date row explains approximate dates in plain words. Under the row, always visible: "Not sure of the exact day? Choose just a year or a month." When the saved date is partial, a second line says what will be saved: "Month only. No day is saved." or "Year only. No month or day is saved." The dialog adds one short line under each control: year ("Needed. 1850 to 2100."), month ("Leave blank if you only know the year."), day ("Leave blank if you only know the month."). The saved values and rules are unchanged from spec 0006 AC-6.
- **AC-15**: The composer does not save a draft. Closing the tab, reloading or pressing Cancel with unsaved content still asks first, as in spec 0006 AC-19.
- **AC-16**: The composer works at 1440, 1280, 1024, 768, 430, 390, 375 and 360px wide in both themes, with no sideways page scroll, at 200% text zoom, with every control at least 44px, and every control, the photo area, the strip and the date dialog usable with the keyboard alone. Every state (empty, dragging, uploading, failed, error, sharing) is said in words.
- **AC-17**: `/styleguide` shows the soft `Field` and `TextArea` (rest, focus, error, disabled) and the empty and dragging states of the photo area, in both themes.
- **AC-18**: Nothing else changes: no new route, no new index, no change to the upload sign route, the reservation token, `createMomentAction`'s upload and tagging steps, the Moment page content or the feed order. Existing tests pass, with the ones that assume a required title, two steps or the "Add more" button updated.

## Decision

**Chosen option**: Option 1: Reshape the existing `NewMoment` into one screen, add one `PhotoArea` and one `momentLabel` helper

Keep `/new`, the reservation, `usePhotoUploads`, `PhotoTiles` (reorder), `PeoplePicker`, `MomentDateField` and `createMomentAction`. Remove the step state, add a `PhotoArea` around the photo parts for drop and the Add tile, add a soft variant to the shared fields, make `title` optional end to end with one display helper, and move Share into a fixed bar.

**Implementation skills**: `vercel-react-best-practices` (`.agents/skills/vercel-react-best-practices/`) · `tailwind-css-patterns` (`.agents/skills/tailwind-css-patterns/`) · `vercel-composition-patterns` (`.agents/skills/vercel-composition-patterns/`)

## Feature design

**Design source**: the existing design system and current UI (specs [0012](../0012-redesign-design-system/index.md) and [0013](../0013-redesign-hearth-and-cards/index.md): tokens, `Field`, `Dialog`, `Banner`, `Button`, `PhotoTiles`). No new colors, radii or fonts.

**What this replaces in earlier specs**
- 0006 AC-2 (two steps, "Write without photos"), AC-4 (required title), the step 1 screen, the "Add more" button of AC-3, and the two step layout of AC-23. The rest of 0006 stands.
- 0010 and 0013: where they show a Moment's title, an empty title is now possible (AC-4). 0013 AC-4 says the caption shows the title as a link; with no title the link is the date line and "more".
- 0011 AC-4 notification sentences gain the untitled wording.

**Data model** (one change to spec 0002):

| Entity | Field | Before | After |
|---|---|---|---|
| Moment | `title` | required, 1 to 120 characters | optional, `default: ""`, trimmed, up to 120 characters |
| Moment | content rule | a title was always there | a photo, a title or a caption must be present (checked in `pinMoment`, not a schema rule) |

No new entity, field, index or migration. Moments written before this change keep their titles. An empty title is stored as `""`, never left out, so every reader keeps treating `title` as a string.

**Screen layout**
- `/new` (server page unchanged apart from the loading skeleton, which becomes two columns and also renders `data-hide-tab-bar` so the tab bar does not flash in and out). It renders one client `NewMoment`.
- A heading row: `h1` "New Moment" and a Cancel button.
- Two columns from 768px (`md`), one column below it:
  - **Left, `PhotoArea`**: the drop zone when empty, otherwise `PhotoTiles` (preview, strip with the Add tile, Remove, Retry, count, notice).
  - **Right, fields in this order**: Title (soft `Field`, a larger text size), Caption (soft `TextArea`, 5 rows, remaining count), Who was there (`PeoplePicker`, its search box uses the soft variant), Place (soft `Field`), Date (soft row that opens the dialog, with the hints of AC-14).
- **`ShareBar`**: `sticky bottom-0` in the page column at every width, solid `bg-background`, a top border, the reason line (`role="status"`) on the left and the Share button on the right, bottom padding `max(0.75rem, env(safe-area-inset-bottom))`. No spacer is needed because sticky keeps its place in the flow.
- **Phones and the tab bar**: `/new` renders a marker element `data-hide-tab-bar`, and `globals.css` has `body:has([data-hide-tab-bar]) [data-tab-bar] { display: none; }` (the shell already marks the bar with `data-tab-bar`). No client state and no change to the shell component.
- **Form lock**: the fields and photo area sit inside a `<fieldset disabled={sharing}>`. Cancel is disabled while sharing.

**`PhotoArea`** (`src/components/moments/photo-area.tsx`, client)
- Props: `tiles`, `selectedUid`, `notice`, handlers from `usePhotoUploads`, `disabled`, and `onFiles(files: File[])`.
- Empty state: a dashed box containing an "Add photos" `Button` (opens the hidden file input as today) and the line "or drop photos here" shown only where a hover capable pointer exists (`@media (hover: hover)`).
- Drop: one set of `dragenter`, `dragover`, `dragleave`, `dragend` and `drop` listeners on `window`, added while `NewMoment` is mounted. They react only when `Array.from(dataTransfer.types)` includes `"Files"`, call `preventDefault()` on `dragenter` and `dragover` (so the browser never opens the file), keep a depth counter so the highlight does not flicker, reset it on `drop`, `dragend` and a `dragleave` whose `relatedTarget` is `null`, and on `drop` hand `[...dataTransfer.files]` to the same `pick` function the picker uses. A drag that starts inside the page (flagged on window `dragstart`) is ignored, and composer images have `draggable={false}`, so dragging the preview or a strip photo never adds a photo. Drops are ignored while `disabled` (sharing) or while the date dialog or leave confirm is open. The sortable strip and the listeners read `disabled` themselves, because `<fieldset disabled>` only stops native controls. `ShareBar` and Cancel sit outside the fieldset. Nothing else on the page reacts to a drag.
- `onFiles` filters to images (`file.type.startsWith("image/")`, or an empty type with a `.heic` or `.heif` name). The notice is owned by the hook: `usePhotoUploads.add(files, { rejected })` sets one notice. When a drop has both too many photos and non images, it shows "You can add up to 15 photos." first, then "N files were not photos." Non images alone give "Only photos can be added."
- With photos: `PhotoTiles` as built, minus the "Add more" button, plus a last strip item that is a button tile "Add photos" (not sortable, not draggable, disabled at 15). Its accessible name is "Add photos".
- Highlight state: while a file drag is over the window, the area gets an accent border and the text "Drop to add photos" (announced politely).

**`NewMoment` state** (client): the `step` state is removed. The rest of the state stays (title, story, place, people, date, startDate, status, message, fields, signedOut, confirmCancel). New derived values:
- `hasContent = photos.tiles.length > 0 || title.trim() !== "" || story.trim() !== ""`.
- `waiting` (the reason line), in the order of AC-9.
- `shown` errors as today, plus the server `fields`.
- When the server returns a top level message the form scrolls the banner into view (`scrollIntoView({ block: "nearest" })`) and moves focus to it (`tabIndex={-1}`).

**Soft field variant** (`src/components/ui/field.tsx`): `variant?: "default" | "soft"` on `Field`, `TextArea` and the shell (`FieldShell`). Soft swaps the `CONTROL` class set for a soft set built from existing tokens (a filled surface, `border-transparent` at rest unless the contrast rule of AC-13 needs the strong border token, a 2px focus ring in the accent, a danger ring when `aria-invalid`). Error messages keep their icon and words. The date row button and the people search input take the same soft classes, exported as `SOFT_CONTROL` so there is one definition.

**Title display helper** (`src/lib/moment-label.ts`, browser safe): `momentLabel(title: string, eventDate: string): string` returns `title.trim()` when it is not empty, otherwise `Moment from ${formatEventDate(eventDate)}`. Callers that already have a Moment pass its `eventDate`. `PostMenu` and `DeleteMoment` keep their `title` prop and receive the label from the caller. The visible title line is shown only when `title.trim() !== ""`.

**Date explanation helper** (`src/lib/event-date.ts`): `precisionNote(eventDate: string | null): string | null` returns "Month only. No day is saved." for `YYYY-MM`, "Year only. No month or day is saved." for `YYYY`, and `null` otherwise.

**Value sourcing**

| Action | Value produced / displayed | Source |
|---|---|---|
| `/new` | `hasContent` and the first line of `waiting` | the client state of title, caption and the photo list, trimmed in the browser |
| `/new` | the empty Moment refusal | `pinMoment` counts `title`, `story` and `keepsakes` after trimming; the code `MOMENT_EMPTY` maps to `MESSAGES.momentEmpty` in `src/lib/messages.ts` |
| `/new` | the title saved | the title box, trimmed, may be `""`; Zod allows empty and up to 120 characters |
| `/new` | the date row, hint and precision line | the browser clock read once after mount (spec 0006 AC-6) then `formatEventDate` and `precisionNote` on the built value |
| `/new` | whether a drag carries files | `dataTransfer.types.includes("Files")` |
| `/new` | which dropped files are photos | `file.type` or the file name extension (`.heic`, `.heif`) |
| Post, carousel, menu, delete, card, Lifeline | the name of an untitled Moment | `momentLabel(title, eventDate)` from the Moment's own two fields |
| On This Day tile | the accessible name | `eventDate` is added to `OnThisDayTile` (`src/lib/data/moments.ts`) and `OnThisDayItem` (`src/lib/hearth.ts`); the query already selects it |
| Notification sentence | the name of an untitled Moment | `readableTitles` in `src/lib/data/notifications.ts` returns a map of `{ title, eventDate }` (projection `{ title: 1, eventDate: 1 }`); `momentDate?` is added to `NotificationView` and `NotificationItem` and mapped in `toNotificationItem`; `notification-text.ts` writes "the Moment from {formatEventDate(momentDate)}" when `momentTitle === ""` |
| Notification sentence | "readable or not" | the map having the key means readable (`momentTitle` may be `""`); a missing key means not readable (spec 0011 AC-5). Never decided by whether the title is truthy |

**API surface**

| Endpoint or action | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `createMomentAction` (`src/app/actions/moments.ts`) | Server Action | `title` now optional (trimmed, 0 to 120, default `""`); everything else as in 0006 | as in 0006 | as in 0006 | adds the top level refusal `MESSAGES.momentEmpty` when no photo, title or caption |
| `pinMoment` (`src/lib/data/moments.ts`) | data function | `title` may be `""` | as built | as built | throws `DataError("MOMENT_EMPTY", …)` when `title`, `story` and `keepsakes` are all empty after trimming. The check sits after `optionalText(story)` and before the object checks and any write. `MOMENT_EMPTY` is added to `DataErrorCode` in `src/lib/data/errors.ts` and to the action's code to message map |
| Notifications read (`src/lib/data/notifications.ts`) | data function | as built | `momentDate` added to each item that has a readable Moment | as built | none new |

Zod's old `.min(1, "Give this Moment a title.")` is removed; `trim()` stays before `max(120)` so the browser and the server agree. In the Mongoose model keep `trim` and `maxlength`, drop `required` and `minlength` (a required String rejects `""`), add `default: ""`, and check the inferred type of `title` is still `string` so `hydrate` and `MomentView` compile. Field errors still come only from Zod; the empty Moment rule comes from the data layer and shows as the top level message.

**Key invariants**
- `title` is always a string. Empty means "no title", never missing and never `null`.
- A saved Moment always has a photo, a title or a story. The rule is enforced in `pinMoment`, whatever calls it.
- A dropped file is never opened by the browser on `/new`, and the drop listeners are removed when the page unmounts.
- Share is never enabled while a photo is not ready (spec 0006 AC-15).
- The drop zone and Add tile use the same `pick` path as the file picker, so the 15 photo limit, the queue and the preparing rules live in one place.
- A saved untitled Moment is never given a made up title in the database; the label is computed when shown.

**Security model**
- Unchanged from spec 0006: session checks in the page, the action and the sign route; Companions only on the Moment page; private storage with signed links.
- Dropped files only ever go through the same browser side preparation and the same sign route (reservation token, exact size, `image/jpeg`, 60 links per 15 minutes). No file is read by the server before upload.
- Untitled labels are built from the Moment's own date, so they add no new information to notifications.
- No compliance regime applies beyond spec 0002.

**Edge cases and failure handling**
- Remove the only photo after typing nothing: `hasContent` turns false, Share disables with the AC-2 line.
- A whitespace only title or caption counts as empty on the client and on the server.
- The drop lands on a disabled area (while sharing): the drop is still cancelled (so the page does not navigate) and the files are ignored.
- A drag that carries text or a link, not files: ignored, the browser's own behavior applies.
- Dropping the same file twice: two photos (as with the picker today).
- A drop of more than the remaining room: the first files fill the room, the rest are skipped, the notice says so.
- Share fails after the fields were locked: the lock is released, the banner shows, the text and photos remain (spec 0006 AC-18 and the failure rules).
- Browser without `:has()`: the tab bar stays visible below the share bar. This is accepted; the share bar still works.
- On iOS the on screen keyboard can cover a `sticky` bar. The person dismisses the keyboard to reach Share (accepted, AC-10).
- A Moment with only a date and tagged people: refused with `MESSAGES.momentEmpty`.
- An old open tab of the previous form that submits an empty title is accepted if it has photos or a caption, and refused otherwise; no data has to change.

**Configuration required**: none. No new variables, packages or indexes.

**Critical test scenarios** (each maps to an acceptance criterion in ## Requirements):
- Happy path: open `/new`, type a caption, add no photos, share, land on the Moment page with the message and an empty title not shown, verifies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-11**
- Happy path: drop three image files on the page, see the preview and strip with the Add tile, reorder, remove one, add a title and a friend, share, verifies **AC-6**, **AC-7**, **AC-8**
- Rule: a photo only Moment is accepted; a title only Moment is accepted; a date plus tagged people only is refused with the message and no Moment, on the client (disabled) and on the server, verifies **AC-2**
- Display: an untitled Moment in the feed, the menu name, the delete dialog, the On This Day tile, the compact card, the Lifeline and a "liked" notification all use `momentLabel` and never show a blank, verifies **AC-4**
- Drop: a non image is ignored with the notice; a `.heic` file with no type is accepted; the 16th photo is refused with the notice; a drop never navigates the page (the event default is prevented); the listeners are removed on unmount, verifies **AC-6**
- Failure case: a photo fails, Share stays disabled with the reason, Remove clears it, verifies **AC-8**, **AC-9**
- Failure case: share twice and a lost reply give one Moment, with and without photos, verifies **AC-11**
- Failure case: a server refusal for a field shows under that field; a non field refusal shows in the banner with focus and scroll, verifies **AC-12**
- Date: the hint always shows; a month only date shows "Month only. No day is saved."; the dialog lines show; saved values are unchanged, verifies **AC-14**
- Fields: the soft variant shows focus, error and disabled states; the default variant is unchanged on sign in; the contrast test passes in both themes, verifies **AC-13**
- Layout: at 360, 375, 390, 430, 768, 1280 and 1440 wide there is no sideways scroll, the share bar is reachable, the tab bar is hidden on `/new` on phones only, verifies **AC-10**, **AC-16**
- Unit: `momentLabel`, `precisionNote`, the notification sentence for untitled and unreadable, `pinMoment` empty rule, verifies **AC-2**, **AC-4**, **AC-14**
- Manual: real iPhone and Android pass (keyboard over the share bar, press and hold reorder, HEIC), keyboard only pass, verifies **AC-10**, **AC-16**

## Migration plan

**Strategy**: no migration needed. Existing Moments keep their titles; the `title` field only gets looser.
**Phases**:
1. Make the title optional through the model, the action, the data layer and every place that shows a title, behind the existing two step screen. This ships safely on its own.
2. Replace the two step screen with the one screen, the photo area and the share bar.
**Rollback**: revert the commits. Untitled Moments already saved would then show a blank title in the old screens, so if phase 1 has shipped, keep the model and display changes and revert only the screen.
**Risks**: a place that still assumes a non empty title (a link with no text, a blank accessible name). Phase 1 includes a search for every `.title` use and the tests of AC-4.

## Build plan

Approach: **Skateboard** (project default). Phase 1 is a usable whole in the current screen (optional title, end to end). Then the one screen, then the photo area, then polish.

1. [x] Optional title, end to end: Moment model (`default: ""`, no `required` or `minlength`), `pinMoment` minimum content rule with `MOMENT_EMPTY` and `MESSAGES.momentEmpty`, the Zod change in `createMomentAction`, `momentLabel`, and its use in the post, menu, delete dialog, On This Day tile, compact card, Lifeline, Moment page heading, and the notification read and text (`momentDate`); update the existing screen to label the title "Title, optional" and to enable Share by the new rule; data and component tests, satisfies **AC-2**, **AC-3**, **AC-4**
2. [x] One screen: remove `step` and the pick screen, two column layout and the heading row, the `fieldset` lock, `ShareBar`, spacing below the form, the `data-hide-tab-bar` rule in `globals.css`, the new loading skeleton, satisfies **AC-1**, **AC-9**, **AC-10**, **AC-11**
3. [x] `PhotoArea`: the empty drop zone, the Add tile in the strip (remove "Add more"), the window level drop handling with highlight, filters and notices, tests with simulated drop events, satisfies **AC-5**, **AC-6**, **AC-7**
4. [x] Soft fields and errors: `variant` on `Field`, `TextArea` and `FieldShell`, `SOFT_CONTROL`, use in the composer and `PeoplePicker`, the contrast test additions, inline field errors, the top banner with scroll and focus, satisfies **AC-12**, **AC-13**
5. [x] Date explanation: the always visible hint, `precisionNote` and its use under the row, the plain words in the dialog, tests, satisfies **AC-14**
6. [ ] Styleguide additions, update the tests that assumed a required title, two steps or "Add more", leave guard check, then the walk at eight widths in both themes, keyboard pass, and a real phone pass, satisfies **AC-8**, **AC-15**, **AC-16**, **AC-17**, **AC-18**

## Consequences

**Positive**:
- Writing and photos happen in any order on one screen, and Share is always in reach.
- A bare photo or a few words can be shared without inventing a title.
- Drag and drop makes adding many photos quick on a desktop.
- Nothing changes in uploads, tagging, access or storage, so the risky parts stay as tested.
- The soft field variant is reusable by the Circle and Settings redesigns (rows 19 and 20) without changing them now.

**Negative / tradeoffs**:
- A Moment can now have no title, so every place that showed one needs a rule. A missed place shows a blank. Task 1 and its tests are there to catch that.
- A permanent drop listener on the whole page is a little more code than a drop zone alone. It is worth it because a missed drop would navigate away and lose the form.
- Hiding the phone tab bar on `/new` removes a quick way to jump to other tabs from the composer. Cancel and the leave guard cover leaving.
- A bottom bar can sit under the on screen keyboard on iOS. The person dismisses the keyboard to share.
- No drafts: closing the tab still loses the page, as in spec 0006.
- The soft look must keep the control edge visible (3:1), so it may keep a thin border where the fill alone is too faint. "Fewer borders" is a goal, not a rule.
- Two sentence forms for an untitled Moment ("Moment from 15 June 1998" and "the Moment from 15 June 1998") exist so that sentences read well.

**Neutral**:
- Moments still cannot be edited after sharing, so a Moment shared without a title stays untitled until editing is designed.
- Feature 18 (mobile navigation) will replace the phone tab bar. Its Create entry should open this screen and may drop the `data-hide-tab-bar` rule.
- Existing Moments are unchanged. No `pnpm db:indexes` run is needed.

## Follow-up

- [ ] Update spec 0006: mark AC-2, AC-4, the step 1 screen and the two step layout as replaced by this spec.
- [ ] Update spec 0002: `title` is optional, and a Moment needs a photo, a title or a caption.
- [ ] Update `docs/scope/scope.md` row 17: link this spec and add the build sub boxes.
- [ ] Draft saving (device or full) is deferred; revisit if people lose text in practice.
- [ ] A paste from the clipboard for photos was not chosen; add later if wanted.
- [ ] Feature 18: decide whether Create keeps hiding the phone tab bar.
- [ ] Rows 19 and 20 can adopt `variant="soft"` for their fields.
- [ ] Skills not yet in `AGENTS.md`: check that `vercel-react-best-practices`, `tailwind-css-patterns` and `vercel-composition-patterns` are listed in root `AGENTS.md` under `## Agent skills`.
- [ ] Real iPhone and Android pass: keyboard over the share bar, HEIC, press and hold reorder.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
