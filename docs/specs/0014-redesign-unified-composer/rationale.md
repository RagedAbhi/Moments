# 0014 Rationale: the unified composer

This file is the decision record for [index.md](index.md). The build does not need it.

## Context

New Moment (spec [0006](../0006-pin-a-moment/index.md)) is a two step flow: step 1 is a big "Add photos" button or "Write without photos", step 2 is the form. It works and is well tested, but it asks people to decide how they will share before they have anything to share, and it hides the photos and the words from each other. The scope (row 17) asks for one screen, with the photo area on the left and the fields on the right, a Moment that can start with words, an optional title if the rules allow it, clearer errors and feedback, lighter fields, an explanation of approximate dates, and a Share that stays reachable on a phone.

Three things in the current code shape the work:
- The title is required in three layers: the Mongoose model (`required`, `minlength: 1`), the Zod check in `createMomentAction` ("Give this Moment a title.") and `pinMoment`. The title is then shown or used as a name in the post, the options menu, the delete confirmation, the On This Day tiles, the compact card, the Lifeline and notification sentences. Notifications also treat an undefined title as "not readable", so an empty title must stay distinct from a missing one.
- Photos are optional already. A Moment with only words is allowed today; the second step is the only thing that makes it feel hidden.
- The phone shell already has a sticky bottom tab bar (spec 0012). A second fixed bar on the same edge would collide with it.

> ⚠️ Premise note: "Fewer borders" on form controls works against the rule that the edge of a control must be visible (3:1 against the page). A fill alone is often too faint, especially in dark mode. The soft variant therefore keeps a thin border in the strong border token wherever the fill does not reach 3:1, and the contrast test from spec 0012 is extended to cover it. Feature 18 (mobile navigation) will replace the phone tab bar, so hiding it on `/new` is a small, local step and not a navigation decision.

## Options considered

### Option 1: Reshape the existing `NewMoment` into one screen, with a shared title label helper

Remove the step state, put the photo area and fields side by side, add a `PhotoArea` for drop and the Add tile, make the title optional end to end, and show untitled Moments through one `momentLabel` helper.

**Pros**:
- Reuses everything proven: the upload hook, the reorder strip, the people search, the date dialog, the action and the sign route.
- One display rule for untitled Moments instead of many local guesses.
- Ships in slices; the optional title is useful on its own.

**Cons**:
- Touches many display places for the title, so a missed one shows a blank.
- The page needs window level drop listeners to be safe.

### Option 2: A modal composer over the feed

Open the composer as a full screen dialog from the Hearth, close to how Instagram works.

**Pros**:
- Feels light and keeps the Hearth behind it.
- Fits a future Create button well.

**Cons**:
- Gives up the `/new` route, its proxy rule and the tab highlight from spec 0006, and the leave guard becomes harder (Escape, backdrop clicks, browser back).
- A dialog holding drag and drop, a date dialog and a people search is a dialog inside a dialog.
- Deep links and the "New Moment" button in the empty Hearth would need rework for little gain.

### Option 3: Keep two steps and only restyle

Keep step 1 and step 2, soften the fields, and make the title optional.

**Pros**:
- Smallest change and lowest risk.

**Cons**:
- Does not deliver the point of the row: one screen, writing before photos, a drop target always in view.
- Leaves the "Write without photos" link, which makes words feel second class.

## Rationale

Option 1 is chosen because the force in this code is that the risky parts (direct uploads, reservation, tagging, repeat share) are done and tested, and the problem is the shape of the screen. Reshaping the one component keeps `/new`, its guards and its tests, and moves only the layout and a few rules. Option 2 would trade a working route and leave guard for a different feeling, and Option 3 would not meet the scope.

The other choices made with the engineer, and the calls made here:
- **Title optional, shown only when typed** (over a generated fallback or staying required). A photo first feed does not need a title on every post, and a generated title would put guessed words in notifications. The runner up, a fallback made from the caption, would leak caption text into notifications and can cut a sentence badly.
- **Minimum content is a photo, a title or a caption** (over "a photo or a caption" or "nothing"). A title is a real thing to share, and a fully empty Moment is never useful. The rule lives in `pinMoment` so every caller gets it.
- **Untitled name is the date text** (over caption words or just "a Moment"). It always exists, is never wrong, and tells two untitled Moments apart in the delete dialog. Notification sentences use "the Moment from …" so they read well.
- **No drafts** (over text only or full drafts). Photos cannot be restored cheaply (the upload token lasts six hours, files live in the browser), and saved text on a shared device is a privacy risk. The leave guard stays. Revisit if people lose text.
- **Share stays disabled while photos upload** (over publishing when ready). It is the tested behavior, there is no half published Moment, and the reason line says why.
- **Soft variant on the shared fields, used by the composer first** (over a global restyle or local styles). It avoids surprise changes to sign in and Settings, and gives rows 19 and 20 a ready variant.
- **Date help is always visible** (over dialog only or inline fields). People who never open the dialog still learn that a year or a month is enough, and the screen stays short.
- **Drop zone always visible, drop anywhere on the page** (calls made here). A drop anywhere is more forgiving, and without a page level handler a missed drop makes the browser open the file and lose the form. Paste from the clipboard was left out as rare.
- **Share bar sticky at every width, phone tab bar hidden on `/new`** (calls made here; the runner up was a measured bottom offset above the tab bar). Hiding by a `:has()` rule needs no client state or shell change, makes the composer a focused task (fewer accidental exits), and Feature 18 will rework the bar anyway.
- **Route stays `/new`** (inferred, see Option 2).
- **Fields stacked on the right** (call made here): Title, Caption, Who was there, Place, Date. Putting place and date side by side saves little height and complicates the narrow widths.
- **Visible labels stay** on the soft fields ("Title, optional"), because a placeholder alone disappears while typing and fails some screen readers.

No References section: the engineer was not asked for one, so the default is none.
