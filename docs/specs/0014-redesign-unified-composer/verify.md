# Verify: redesign unified composer · spec 0014 · updated 2026-11-13
_Steps derived from spec 0014 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open `/new` signed in → photo area and every field are on screen at once, no "Write without photos" link, one column below 768px and two columns from 768px → AC-1
- [ ] Type a caption only, press Share → lands on the Moment page with "Moment shared", no title line shown, a screen reader only heading → AC-2, AC-3, AC-4
- [ ] Clear everything → Share is disabled and the line says "Add a photo, a title or a caption to share." Add only a title, then only a photo → Share enables each time → AC-2
- [ ] Type a date and tag a friend only (no photo, title or caption) → Share stays disabled → AC-2
- [ ] Share a Moment with no title, then look at the feed, the options menu name, the delete dialog, the photo carousel name, an On This Day tile (use a Moment dated today in an earlier year) and a "liked" notification → each says "Moment from 15 June 1998" style words, never a blank → AC-4
- [ ] Empty photo area on desktop shows "or drop photos here"; on a phone it shows only the button → AC-5
- [ ] Drag three images onto any part of the page → highlight "Drop to add photos", then three photos appear in the strip; drop a `.txt` file → "Only photos can be added."; drop a file on the empty margin → the browser does not open it → AC-6
- [ ] Drag a photo already in the strip → no highlight and no new photo is added → AC-6
- [ ] With photos, check preview, strip, the Add tile at the end, Remove, Retry on a failed photo, "N of 15", drag reorder, keyboard reorder (Space, arrows, Space) → AC-7
- [ ] Fail a photo (offline) → Share is disabled with the reason in words; Remove it → Share enables → AC-9
- [ ] At 360px: Share bar sits at the bottom above the safe area, the phone tab bar is hidden on `/new` and back on `/` → AC-10
- [ ] Press Share → button says "Sharing…", fields, photo area and Cancel are locked → AC-11
- [ ] Type 121 characters in the title → message under the field with an icon, Share blocked; fix it → clears → AC-3, AC-12
- [ ] Cause a server refusal (cancel a pending tag before Share) → banner at top with focus and scroll, not hidden under the top bar → AC-12
- [ ] Look at the soft fields in both themes: focus ring is visible, error state shows a danger ring plus words, disabled is clear; sign in and Settings fields look unchanged → AC-13
- [ ] Date row: hint "Not sure of the exact day? Choose just a year or a month." always shows; pick month only → "Month only. No day is saved."; open the dialog → one plain line under year, month and day → AC-14
- [ ] Type text, press Cancel → asks before leaving; with nothing typed → leaves at once; reload with text → browser asks → AC-15
- [ ] Walk 1440, 1280, 1024, 768, 430, 390, 375 and 360 wide in both themes: no sideways scroll, 44px targets, keyboard only, 200% zoom → AC-16
- [ ] Open `/styleguide` → soft field states and both photo area states show in both themes → AC-17
- [ ] Share a Moment with photos, tag a friend and a pending person → uploads and tagging behave as before → AC-8, AC-18
- [ ] Real iPhone and Android: keyboard over the Share bar, HEIC photo, press and hold reorder → AC-10, AC-16

## Commands
- [ ] `pnpm typecheck` → no errors → AC-18
- [ ] `pnpm lint` → no errors → AC-18
- [ ] `pnpm test` → all pass, including the empty Moment rule, `momentLabel`, `precisionNote`, drop handling and the soft fields → AC-2, AC-4, AC-6, AC-13, AC-14
- [ ] `pnpm build` → builds → AC-18

## Value sourcing checks
- [ ] Empty Moment refusal: call `createMomentAction` with no title, caption or photos but a date and a friend → refused with the message, no row written → AC-2
- [ ] Title saved: share with a title of spaces and a caption → saved as `""` → AC-3
- [ ] Date row and hint: change the device clock near midnight → starting day is the local day; Today button re-reads it → AC-14
- [ ] Drop file test: a typeless `.heic` is accepted, a typeless `.pdf` is refused → AC-6
- [ ] Untitled label: a Moment with date `1998`, `1998-06` and `1998-06-15` reads "Moment from 1998", "June 1998", "15 June 1998" → AC-4
- [ ] Notification: untitled readable Moment says "the Moment from …"; a Moment the viewer can no longer read says "a Moment" → AC-4
- [ ] On This Day name: the tile accessible name uses the Moment's own `eventDate` → AC-4

## Acceptance-criteria coverage
- AC-1 … one screen steps · AC-2 … empty rule and Share reason · AC-3 … optional title · AC-4 … untitled display · AC-5 … empty drop zone · AC-6 … drop · AC-7 … preview and strip · AC-8 … unchanged upload and tagging · AC-9 … Share reasons · AC-10 … sticky bar and tab bar · AC-11 … sharing lock · AC-12 … errors · AC-13 … soft fields · AC-14 … date help · AC-15 … leave guard · AC-16 … widths and keyboard · AC-17 … styleguide · AC-18 … nothing else changes
