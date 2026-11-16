# Verify: Redesign Hearth and Moment cards · spec 0013 · updated 2026-11-13
_Steps derived from spec 0013 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open the Hearth signed in with a few Moments → header, then the strip (only if it has any), then mentions (only if any), then the feed, in one centred 43rem column with nothing beside it at 1440px → AC-1
- [ ] Look at one post → header (avatar, author with a quiet "with" line, date and place, three dots), photo, heart and Echo row, Liked by, serif title with a 2 line story, up to two Echo previews, an "Add an Echo" row; no typing field in the card → AC-2
- [ ] Use a tall, a square and a very wide photo → frames are 4:5, 1:1 and 16:9 at most; a Moment with no photo shows the placeholder → AC-3
- [ ] Open a Moment with a long story → the feed cuts it at 2 lines with "more"; the Moment page shows all of it → AC-4
- [ ] Moments with 1, 2, 3 and 6 Companions, as the author and as a Companion → the "with" line reads "with you", "with you and Maya", "with you, Maya and 1 other", "with you, Maya and 4 others"; as the author "you" is left out; none on the Moment page → AC-5
- [ ] Open the three dots as a friend and as the author → Open Moment and Copy link for both, Delete Moment (danger style) only for the author; Escape returns focus to the three dots → AC-6
- [ ] Copy link, then paste in a new tab (value source: `window.location.origin` plus the Moment path) → the Moment page opens and the toast said "Link copied" → AC-6
- [ ] Delete from the feed as the author → the confirm dialog opens, deleting removes the post and the "Moment deleted" toast shows; focus is not lost on Keep it → AC-6
- [ ] Like a post, unlike it, like again; double tap a liked photo → the heart fills with a short pop only when it goes from empty to filled; counts update and roll back on failure; no heart for a reader → AC-7
- [ ] Press the Echo icon, then the Echo count, then Add an Echo → all open the same panel; the last one focuses the field; on the Moment page the Echo icon still goes to the thread → AC-8
- [ ] In the panel, add an Echo, then close and reopen it → the thread reloads with the new Echo, the card count and previews update, a half typed Echo is still there on reopen; Escape or the close button returns focus to the control that opened it → AC-9
- [ ] Open the panel as a reader, as a former friend and on a full Moment → no field for a reader; the existing notice lines for the others → AC-9
- [ ] Delete the Moment in another window, then open the panel → "This Moment is no longer available." and the card says so too → AC-9
- [ ] Share Moments across several days, then set the computer or browser time zone so a post falls just before and just after midnight (value source: the browser's own calendar days) → headings read Today, Yesterday, This week, then months ("October" this year, "October 2025" earlier), never repeat, and move with the time zone → AC-10
- [ ] Scroll the feed to load more → the last group continues, no duplicate heading, headings stick under the top bar (with the notch on an installed iPhone) → AC-10
- [ ] On a day that has a full date Moment in an earlier year (value source: the browser's local month, day and year) → the strip shows tiles with year and title, latest year first, at most 8; a year only or month only Moment never shows; with none, nothing shows and no gap → AC-11
- [ ] Break the strip (stop the server action) → the Hearth still loads and nothing shows for the strip → AC-11, AC-13
- [ ] Open a Moment from the title, the date line and "more" in a current Chrome and in Safari → the lead photo morphs into the Moment page or fades briefly; with reduced motion on it changes normally; the photo itself is not a link → AC-12
- [ ] Reload the Hearth on a slow connection → two card shaped skeletons show, then the feed; the empty Hearth, the Try again banner and the "You are all caught up" line are unchanged → AC-13
- [ ] Look at `/styleguide` in both themes → the compact `MomentCard` (serif title, no gradient), a group heading, an On This Day tile, the card header with its menu and the post skeleton → AC-14, AC-17
- [ ] Walk the Hearth and a Moment page at 1440, 1280, 1024, 768, 430, 390 and 375px in both themes and at 200% text zoom → no sideways page scroll (the strip scrolls inside its box), every control at least 44px, menu, panel and strip work by keyboard alone → AC-16

## Commands
- [x] `pnpm test` → all tests pass, including the post, panel, strip, `groupLabel`, `withLine`, `listOnThisDay` and `MomentCard` tests → AC-15
- [x] `pnpm typecheck` and `pnpm lint` → clean → AC-15
- [x] `pnpm build` → compiles → AC-12, AC-15

## Acceptance-criteria coverage
- AC-1 covered by step 1 · AC-2 by step 2 · AC-3 by step 3 · AC-4 by step 4 · AC-5 by step 5 · AC-6 by steps 6 to 8 · AC-7 by step 9 · AC-8 by step 10 · AC-9 by steps 11 to 13 · AC-10 by steps 14 and 15 · AC-11 by steps 16 and 17 · AC-12 by step 18 · AC-13 by steps 17 and 19 · AC-14 and AC-17 by step 20 · AC-15 by the three commands · AC-16 by step 21
