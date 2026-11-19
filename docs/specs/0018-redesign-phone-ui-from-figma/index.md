# 0018. Redesign the phone UI from the Figma

**Date**: 2026-11-18 (updated 2026-11-19 to match the built app)
**Status**: In Progress

## Summary

Moments gets the look of your Figma: a sunset orange accent on plain dark and light backgrounds, Lora headlines with Inter text, soft rounded fields, and a new welcome page (a sunset gradient with the camera mark, Moments., Capture · Relive · Share and Get Started), a list style Settings with sub pages, and an Edit profile screen. The bottom bar stays as it is today (Hearth, a raised plus, Circle, with the bell and your picture on top). Theme gains a third choice, Use device setting. On phones the Hearth is a plain feed (photo mosaic, date and place chips, a compact On This Day card), a Moment page and New Moment take the whole screen with the Echo or Share bar at the bottom, and the top bar names the page, with a back arrow on sub pages. Corners are rounder and the light theme uses soft grays with a deeper orange. Anything in the Figma the app cannot do today (Saved, Drafts, Bio, photo avatars, privacy toggles, blocked people, Google and Apple sign in, notification filters) is left out on purpose. Data, rules and sign in stay as they are, except one new rule that lets you change your display name.

## Context

See [rationale.md](rationale.md). It records the problem, the options and the reasons.

## Requirements

**Design source**: four images in `docs/design/` (`Light screens.png`, `Dark screens.png`, `UI kit.png`, `Moments — Dark & light app collection.png`). Layout and wording come from them. Colours do not: the backgrounds are plain neutral dark and light, and the only colour is the accent, a darker sunset orange, which is the engineer's pick. The welcome page follows the onboarding image the engineer supplied (the 2026-11-19 update below). History: the first version kept the old violet backgrounds, then a warm brown set was tried on 2026-11-18, and the engineer asked for plain neutral backgrounds with just the accent. Where this spec and an image differ, this spec wins.

**User stories**:
- As a member on my phone, I see one calm look on every screen in light and dark, with a sunset orange accent.
- As a visitor, I open the app and see a welcome page before I sign in.
- As a member, I open Settings as a short list and go into one topic at a time.
- As a member, I change my display name from Edit profile.
- As a member, I can follow my phone's light or dark setting.

**Acceptance criteria**:
- **AC-1**: Both themes use the sunset orange accent. Light accent `#b83c09` (deeper than before; hover `#9a3412`), dark accent `#f58a3a` (hover `#f9a561`). The neutral tokens are plain grays with no color cast. Dark: background `#121212`, card `#1c1c1c`, raised `#262626`, foreground `#f5f5f5`, muted `#a3a3a3`, border `#2e2e2e`, border strong `#8a8a8a`, success `#8fa58f`, accent foreground `#121212`. Light (updated 2026-11-19, soft grays so the cards stand out): background `#f0f0f0`, card `#fafafa`, raised `#ebebeb`, foreground `#1a1a1a`, muted `#5f5f5f`, border `#dcdcdc`, border strong `#7c7c7c`, accent foreground `#ffffff`. Danger, scrim and avatar tokens keep today's values. A soft tint token `accent-soft` exists (light `#fef2e6`, dark `#3b2314`) for chips, icon tiles and the on this day card. Four sunset tokens drive the welcome page: `sunset-top`, `sunset-mid`, `sunset-bottom` and `sunset-glow` (dark `#a8440f`, `#6b2f12`, `#121212`, `#f58a3a`; light `#f59e5b`, `#fbc9a0`, `#fff1e4`, `#ffd9a8`). The earlier light values (background `#fafafa`, card `#ffffff`, raised `#f2f2f2`, border `#e5e5e5`, border strong `#8a8a8a`, accent `#c2410c`) are replaced by the ones above. The old violet accent family, the violet backgrounds, the terracotta values (`#b4492a`, `#f2a07b`) and the warm brown and cream backgrounds are gone from the code. The browser tab color, the installed app strip (`APP_COLOR`, always the dark background), the app icons and the email template use the same neutral values.
- **AC-2**: The contrast test (`src/app/tokens.test.ts`) passes with the new tokens and has pairs for: accent text on background, on card and on accent-soft; accent foreground on accent; foreground on accent-soft. Text pairs are at least 4.5 to 1, non text pairs 3 to 1. The existing assertions for the old accent and the old backgrounds are updated to the new values.
- **AC-3**: Headlines (h1, h2, display, the wordmark) use Lora and everything else uses Inter, both loaded through `next/font` (Latin subset, `display: swap`, the built in size adjusted fallback) so there is no layout shift. Lora uses weights 500 and 600 and Inter uses 400, 500 and 600. Fraunces, Geist and Geist Mono are removed, and the `--font-mono` token goes with them.
- **AC-4**: The brand mark is the camera icon next to the word Moments (as in the Figma), in the top bar and on public pages. The small accent dot in the wordmark is removed.
- **AC-5**: Fields (text, password, search, textarea, picker) are soft: a filled surface with a 1px border, 12px radius, a visible focus ring and the same error treatment as today (an icon and a message, never colour alone). Primary buttons are full width on phones inside forms, accent fill, with a 12px radius (a pill on the auth pages, AC-9). Secondary, quiet and danger variants exist and match the UI kit.
- **AC-6**: Theme has three choices, saved as a preference: `light`, `dark` or `system` (Use device setting). A missing or invalid cookie means `system`; a saved `light` or `dark` is kept. The first paint script always sets `data-theme` to the resolved `light` or `dark` before paint (with no script the page is dark, as today). While the preference is `system`, a device change while the app is open updates the page; with `light` or `dark` the listener does nothing. The browser tab color follows the resolved theme. The installed app keeps its always dark status strip and title bar (spec 0008 AC-6 and its tests stay as they are). The ink reveal plays only when the resolved theme actually changes: pressing Light while the device is already light does not play it.
- **AC-7**: A signed out visit to exactly `/` (no path, no query) redirects to `/welcome`. Every other signed out path redirects to `/sign-in?next=...` as today, and invite links, reset links and email links are unchanged. A signed in visit to `/welcome` redirects to `/`. `/welcome` is a public path, lives outside the `(app)` layout, and the rule is a small tested function in `src/lib/proxy-rules.ts`. A signed out installed app (start URL `/`) opens the welcome page. Signing out still lands on `/sign-in`, and a stale cookie visit is handled as today.
- **AC-8**: `/welcome` shows, on a full height (`100dvh`) sunset gradient built from the sunset tokens (no image): a vertical blend from `sunset-top` through `sunset-mid` (at 55 percent) to `sunset-bottom`, with a soft glow of `sunset-glow` at about 40 percent opacity near the middle of the page. Centered: the large camera mark, the word "Moments.", and the line "Capture · Relive · Share". At the bottom: a **Get Started** button to `/sign-up` and a small "Already have an account? Sign in" link to `/sign-in` (kept so people with an account can still get in). Text is the theme's foreground color. There is no pager dots row, because there is one welcome screen. It works in both themes, respects the safe areas and shows no sideways scroll at 360 wide.
- **AC-9**: Sign in, sign up, Verify your email and Reset password (forgot and reset) use the layout of the engineer's onboarding image (2026-11-19). Every page has a back arrow top left, the camera mark over "Moments." centered, a centered serif headline with a helper line, and a footer line at the bottom. **Sign in**: "Welcome back 👋" (the emoji is hidden from screen readers), "Continue your journey.", Username and Password fields, "Forgot password?" flush right under the password, a full width pill **Sign in** button, and "Don't have an account? Sign up". **Sign up**: "Create your account", "Join your close circle on Moments.", fields Username (hint "a-z, 0-9 and _ (3 to 24)" small and flush right), Display name, Email and Password (hint "8 to 128 characters."), a pill **Sign up** button, and "Already have an account? Sign in" with the confirmation email sentence under it. **Verify your email** (shown after sign up, and as "Confirm your email first" when an unconfirmed person signs in) replaces the brand and headline with a large mail mark, a headline, "We sent a confirmation link to" and the address in bold, a quiet note "The link works for 24 hours.", and the existing buttons (Send a new link, Use a different address, Go to sign in). Fields are 52px tall with a 12px radius, a leading icon (user, edit, mail, lock), the label kept for screen readers and shown as the placeholder, and a Show or Hide password eye (a 44px target). Buttons are 52px pills. Spacing is an 8 point rhythm: 32px between blocks, 16px between fields, 24px side margins. Behaviour, limits, messages and links are unchanged. Not built: Google and Apple sign in, "or continue with", the Open your email button, and the "pending accounts are deleted after 7 days" line (no such rule exists). The theme switch stays at the bottom of these pages.
- **AC-10**: The Hearth is a plain feed (updated 2026-11-19). The page has no greeting line, no date line and no group headings (its `h1` is for screen readers only), so it opens with the install banner when one applies, the compact On This Day card, then the posts. **On This Day** is one compact card on a card surface: a clock tile on `accent-soft`, "On this day · Nov 19", "N moments from past years", up to two small overlapping thumbnails and a chevron. Pressing it opens a row of the past Moments; it shows nothing while loading, when there are none, or when the load fails. **Post card** (feed): avatar and name with a "time ago · place" line (place is the Moment's optional `place`, left out when empty) and a menu; then the words (title and caption); then the photos: one photo is the carousel with its 1/N counter, two photos sit side by side, and three or more show a large photo on the left with two stacked on the right and "+N" on the last cell, each cell opening the Moment; then the action row (heart, Echo, and a **people icon** with the number of tagged Companions, the author left out, which opens a short list of who is in the Moment, shown only when there is at least one); then a **date chip** (calendar icon and the Moment's date) and, when a place exists, a **place chip** (pin icon and the place). The Hearth has no mentions section. The feed, likes, Echo panel and paging behave as today. There is no bookmark, no Saved and no filter chips.
- **AC-11**: The phone bottom bar keeps Hearth, the raised New Moment and Circle (spec 0016 AC-1) and is restyled to the Figma: flat, labels under icons, the active item in the accent with a thin marker. The New Moment button is a raised plus (updated 2026-11-19): a 56px accent circle that rises past the top line of the bar, with a ring in the page color and a soft shadow. The top bar keeps the bell with its badge and your picture, and its left side follows AC-23. Badges and safe areas are unchanged. On phones the top bar and the bottom bar are both hidden on New Moment and on a Moment page (AC-12, AC-13). This is a `HideChrome` effect that sets `data-hide-chrome` on the page while that screen shows and removes it when the screen goes away.
- **AC-12**: New Moment fills one phone screen with no top bar and no bottom bar (updated 2026-11-19). It has a back arrow at the top left, the photo strip (thumbnails with a small remove button and an Add tile with a plus), a Title field, a "The story" field with a count, a date row and a place row, "With your people" with Add, a quiet line with a lock icon "Only the people you tag can see this" (not a button), and a bar that sticks to the bottom with the **Share Moment** button (a send icon, "Sharing…" while it works). The reason Share cannot be pressed yet is shown in words, as in spec 0014. Everything in spec 0014 still works (drop zone, reorder, progress, validation, optional title, leave guard). There is no Drafts link and no custom photo library screen: photos come from the phone's own picker.
- **AC-13**: The Moment page fills the phone screen with no top bar and no bottom bar (updated 2026-11-19). At the top are a back arrow and, for the author only, a **trash icon** that opens the existing delete confirmation. Then the large photo with its 1/N counter, the title, "by name · date", the place line with a pin, the caption, and the like and Echo counts. Under that are two **tabs**, "Echoes (N)" and "Companions (N)" (N is the length of the Moment's existing `echoes` and `companions`). Both panels stay mounted so a half typed Echo is kept; Echoes is first, so a link to `#echoes` lands on it. The Companions tab lists the people in the Moment (you shown as "You") and, when there are any, a "Waiting to join" line. The **Echo bar** sticks to the bottom of the screen: the Echo field with an **icon send button**. No bookmark. Likes, Echoes, mentions, viewer and author delete behave as today.
- **AC-14**: Circle (updated 2026-11-19) has the search field, then "Friend requests" with the count of waiting ones, split into "Waiting on you" (Accept is the accent pill, then Decline) and "Waiting on them", then **Your Circle (N)** as a list of rows (avatar, name, @username, chevron) that open the person's profile, or the short line "No one is in your Circle yet. Search above to add someone." The page `h1` is for screen readers only and the top bar names the page (AC-23). There is no plus button. The Circle count on your profile still opens the full list at `/profile/circle`, with the same rows.
- **AC-15**: Notifications (updated 2026-11-19) are a list of rows, each with an avatar, one short sentence, the relative time, the Moment photo preview on the right (rounded) and an unread dot (the sentence also carries a screen reader only "Unread:", so color is never the only signal). The page `h1` is for screen readers only; the top bar names the page and shows a back arrow to the Hearth (AC-23). There is no Today, Yesterday or Earlier grouping and no filter tabs. Friend requests keep Accept and Decline on the row. Mark all read stays.
- **AC-16**: Your profile (updated 2026-11-19) has no "Your story." heading and no settings gear. It shows a small **Edit** button (a pencil icon and the word, secondary style, to `/settings/profile`) at the top right, a large initials avatar, name, @username, and two numbers with a thin divider: **Moments** (Moments where you are the author) and **Circle** (people in your Circle; this one opens `/profile/circle`). Then the Shared by you and Tagged in tabs and the photo grid. Settings is reached from the top bar and the tab bar (AC-17, AC-23), not from the profile. A friend's profile uses the same look but shows no numbers and no Edit button, and keeps spec 0016 AC-11 and AC-12. There is no bio line.
- **AC-17**: `/settings` is a list (updated 2026-11-19: the profile row at the top is gone, because Edit and the numbers live on your profile): YOUR SPACE (Appearance with the current choice as its line, Devices with the line "Sign out other devices", Install Moments) and YOUR ACCOUNT (Email address with its address or "Not added" as the line and a "Not verified" mark when it is not confirmed, Change password, Invite someone), then Sign out. There are no Privacy rows. Only `getEmailStatus` is read for the list. Each row opens its own page with a back arrow and the same title: `/settings/appearance`, `/settings/devices`, `/settings/install`, `/settings/email`, `/settings/password`, `/settings/invite`. Every form, banner, message and limit inside works as it does today (spec 0003 AC-6, AC-7, AC-14; 0008; 0016 AC-13; 0017). The old anchors are replaced by the new routes everywhere they are linked: the install banner (`/settings/install`), Circle search "No one found" link (`/settings/invite`), the "Back to settings" link in the auth forms, and `revalidatePath("/settings")` in the auth actions (now `/settings/email` and `/settings/password` as each form needs). The tests that assert the old anchors are updated. Each page's back arrow goes to `/settings` (AC-23). In the top bar and tab bar, Settings counts as active on `/settings` and every `/settings/*` page.
- **AC-18**: `/settings/appearance` shows the three choices as selectable rows with a check (Light, Dark, Use device setting) and two small preview cards for light and dark, drawn from each theme's own tokens. The preview cards are **clickable** (updated 2026-11-19): each is a button named "Switch to light theme" or "Switch to dark theme" that applies that theme, with the ink reveal from the card. The page keeps the Ink or Normal effect switch from spec 0015. The theme switch on 768px and wider in the top bar keeps working and cycles the same choices.
- **AC-19**: `/settings/profile` (Edit profile) changes the display name. The field is prefilled, 1 to 40 characters after trimming (today's rule), the username is shown and not editable, and Save changes shows a toast. A new name shows everywhere on the next page load (the layout is revalidated). At most 10 changes per person per 15 minutes (the existing throttle window; the cap is named in `THROTTLE`); over that, a calm "Slow down a little and try again soon." (a new `MESSAGES` line) appears and nothing changes. An empty name, a name over 40 characters, or one with control characters shows the existing display name message inline and saves nothing. The data function lives in `src/lib/data/users.ts`.
- **AC-20**: The shared parts match the UI kit: the buttons (primary, secondary, quiet, danger, disabled), the form controls, the icons this spec uses (existing icons are kept where they already match, and missing ones are added: camera, send, link, mail, lock, eye, calendar, pin, phone, edit, logout, shield, search, share, back arrow), the bottom bar and the avatar. The styleguide page shows them all in both themes.
- **AC-21**: Every existing behaviour still works: sign in and out, sign up and confirm, recovery, New Moment and uploads, Echoes, likes, notifications, Circle, profiles, install, email, password, devices, theme and ink reveal. Nothing scrolls sideways at 360, 375, 390 and 430 wide in either theme, and text zoom to 200 percent still works (checked by hand, no automated check). Desktop layouts from 768px up keep their structure and take the new colors, fonts and fields.
- **AC-22**: Keyboard and screen readers: every new page has one `h1`, the Settings list is a list of links, the theme choices are a labelled radio group, the welcome buttons are reachable in order, and focus is visible on every control. Motion respects reduced motion.

- **AC-23**: The top bar names the page (added 2026-11-19). On phones the left of the top bar shows the page title in Lora. A main page (Circle) shows it next to the camera mark; a sub page shows a back arrow and the title: Notifications (back to the Hearth), Settings (back to your profile), and each Settings page, Appearance, Devices, Install Moments, Email address, Change password, Invite someone and Edit profile (back to Settings). The back arrow goes to the previous page when there is one and to the named fallback otherwise. The Hearth and any other address keep the Moments wordmark. Pages that hide the bars (AC-12, AC-13) show their own back arrow.
- **AC-24**: Corners are rounder (added 2026-11-19). The radius tokens are small 8px, medium 12px, large 18px, extra large 26px and control 14px (they were 6, 10, 14 and 20). Cards, photo cells, tiles and preview images use the large or extra large corner, chips and badges are pills, and bottom sheets round their top corners with the extra large radius. The radius scale in spec 0004 no longer matches the app.

## Decision

**Chosen option**: Option 1: Keep the data and rules, replace the tokens and fonts once, and rebuild the phone screens over them in slices (a strangler: old screens keep working until each is moved).

Restyle through the design tokens (one change reaches every screen), add the welcome page, split Settings into sub pages, add the display name rule and the device theme choice, and leave out every Figma item the app cannot do today.

**Implementation skills**: none recorded in the project. Read `node_modules/next/dist/docs/` before writing Next code, as `AGENTS.md` requires.

## Feature design

**Data model sketch**: no new collection, field or index. `User.displayName` (existing, 1 to 40 characters) becomes editable. The reserved `avatar`, `colour` and `emoji` fields stay unused.

**State transitions**: theme preference (`ThemePreference`) is `light`, `dark` or `system`. Missing or invalid cookie means `system`. `resolve(preference, deviceIsDark)` gives the resolved `Theme` (`light` or `dark`), which is what sets `data-theme`. `parsePreference` replaces the default dark of `parseTheme`; `Theme` stays two valued for the colors, the ink and the tests. The theme toggle reads the saved preference as well as `data-theme`, and the 768px toggle cycles Light, Dark, Use device setting. The `setTheme` action accepts all three values.

**Routes and actions**:
| Surface | Kind | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/welcome` | page | none | welcome page | public, bounces signed in to `/` | none |
| `/settings` | page | none | the list, profile row, unread/email state per row | session | redirect to sign in |
| `/settings/profile` | page | none | Edit profile form | session | redirect to sign in |
| `updateDisplayName` | Server Action | `displayName` (string, req) | saved name or an error | session | 422 invalid name, rate limited |
| `/settings/appearance`, `/devices`, `/install`, `/email`, `/password`, `/invite` | pages | none | the existing forms, moved | session | as today |
| `setTheme` (existing) | Server Action | `theme` in `light`, `dark`, `system` | cookie set | none (cookie only) | invalid value ignored |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Hearth greeting | today's date line | a small client part that formats the browser's current date in the browser's time zone (the server clock is not the viewer's day) |
| Profile numbers | Moments you shared | a count of Moments where `authorId` is you (new read query in `src/lib/data`, served by the existing `authorId` index; Moments have no soft delete) |
| Profile numbers | people in your Circle | existing Circle count (spec 0016) |
| Settings list | Email row line and mark | existing `getEmailStatus` (address and confirmed state) |
| Settings list | Appearance row line | the saved theme preference |
| Settings list | profile row name | the session user |
| Welcome page | sky and glow colors | the `sunset-top`, `sunset-mid`, `sunset-bottom` and `sunset-glow` tokens per theme |
| `updateDisplayName` | rate window and cap | `consumeRate` with a per user key and a new cap of 10 in `THROTTLE`, over the existing 15 minute window (decided here) |
| `updateDisplayName` | name rule | existing `LIMITS.displayNameMax` and the display name check in `rules.ts` |
| Theme resolve | device light or dark | `matchMedia("(prefers-color-scheme: dark)")` in the browser |
| Appearance previews | preview card colors | existing tokens for each theme |

**Key invariants**:
- The neutral tokens are plain grays and the only color is the sunset orange accent. Danger, scrim and avatar tokens keep today's values. No violet, terracotta or brown tint is left in the code.
- A color is never the only signal for an error, an unread item or a selected row.
- A signed in person never sees `/welcome`; a signed out person is never sent to `/welcome` from a deep link.
- Nothing here changes who can see or do anything.

**Security model**: unchanged. `updateDisplayName` calls `verifySession`, checks input with Zod, calls a function in `src/lib/data`, rate limits through the existing throttle and never logs the name's owner details beyond the action. The welcome page is public and shows no user data. No compliance scope (no payments, health or regulated data).

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: the contrast test passes for all pairs in both themes with the 2026-11-19 light values (`#f0f0f0`, `#ebebeb`, `#b83c09`), verifies **AC-1**, **AC-2**.
- Happy path: the top bar shows the right title and back target for each listed page and the Moments wordmark elsewhere, verifies **AC-23**.
- Happy path: the Hearth renders no greeting or group headings; the mosaic shows 2 photos side by side and 3 or more with "+N"; the people icon shows only when someone is tagged; the place chip is left out when there is no place, verifies **AC-10**.
- Happy path: on a Moment page the tabs switch between Echoes and Companions and keep a typed Echo, the trash icon shows for the author only, and both bars are hidden on phones, verifies **AC-12**, **AC-13**.
- Happy path: pressing a theme preview card switches the theme, verifies **AC-18**.
- Happy path: signed out `/` goes to `/welcome`; `/moments/abc` goes to `/sign-in?next=...`; signed in `/welcome` goes to `/`, verifies **AC-7**.
- Happy path: theme `system` resolves from the device, `light` and `dark` are kept, a bad cookie falls back to `system`, the installed app keeps its dark colors, and pressing Light on a light device plays no ink, verifies **AC-6**. The tests in `src/lib/theme.test.ts`, `src/app/tokens.test.ts`, the theme switch and nav tests are updated.
- Happy path: rename saves a trimmed name, the new name shows on the profile, verifies **AC-19**.
- Failure case: empty name, 41 characters and the eleventh change in an hour all save nothing and show the right message, verifies **AC-19**.
- Auth/permission: `updateDisplayName` and every `/settings/*` page refuse a signed out caller, verifies **AC-17**, **AC-19**.
- Happy path: each Settings sub page renders its existing form and old `/settings#invite` still lands on `/settings`, verifies **AC-17**.
- Component tests for the restyled parts (field, button, tab bar, avatar, wordmark) keep passing, verifies **AC-5**, **AC-11**, **AC-20**.
- Manual: eight widths from 360 to 1440 in both themes, text zoom and a keyboard pass, verifies **AC-21**, **AC-22**.

## Build plan

Build approach: Skateboard (spec header). The tokens come first because every later screen stands on them, and each slice leaves the app usable.

1. [x] Tokens, fonts and the contrast test: swap accent values, add `accent-soft`, load Lora and Inter, remove Fraunces and Geist, update `tokens.test.ts`, satisfies **AC-1**, **AC-2**, **AC-3**
2. [x] Theme: add `system`, update `src/lib/theme.ts` (script, parse, colors), `setTheme`, the toggle and the tests, satisfies **AC-6**
3. [x] Shared parts: camera mark and wordmark, soft fields, button variants, missing icons, avatar, tab bar and top bar restyle, styleguide, satisfies **AC-4**, **AC-5**, **AC-11**, **AC-20**
4. [x] Welcome page and the proxy rule for the bare address, with tests, satisfies **AC-7**, **AC-8**
5. [x] Public pages: sign in, sign up, Verify your email, forgot and reset restyled, satisfies **AC-9**
6. [x] Hearth: greeting with the viewer's date, On This Day card, post card, satisfies **AC-10**
7. [x] New Moment and the Moment page restyle, satisfies **AC-12**, **AC-13**
8. [x] Circle, Notifications and the profile screens restyle, with the Moments count query, satisfies **AC-14**, **AC-15**, **AC-16**
9. [x] Settings as a list with sub pages: move each existing form, update the old anchor links, satisfies **AC-17**, **AC-18**
10. [x] Edit profile: `updateDisplayName`, rate limit, form, tests, satisfies **AC-19**
11. [x] 2026-11-19 update to match the built app: light grays and deeper accent, plain Hearth with mosaic, chips and compact On This Day, raised plus, hidden bars with the Echo and Share bars at the bottom, tabs and trash icon on the Moment page, Your Circle list, page titles with back arrows, profile and Settings trims, clickable theme cards, rounder corners, satisfies **AC-1**, **AC-10** to **AC-18**, **AC-23**, **AC-24**
12. [ ] The walk: eight widths, both themes, text zoom, keyboard pass, reduced motion, satisfies **AC-21**, **AC-22**

## Migration plan

**Strategy**: strangler. The tokens and fonts change once (slices 1 to 2), so every screen changes color and type at once; then each screen group moves to its new layout (slices 3 to 9) while the others keep their behaviour on the same tokens.
**Phases**:
1. Tokens, fonts, theme, shared parts. Every screen already changes color and type here.
2. New pages: welcome and the Settings sub pages, with the old single page left until the last sub page is moved.
3. Screen by screen restyle, then Edit profile and the final walk.
**Rollback**: each slice is a separate commit, so one can be reverted. Reverting slice 1 restores violet and Fraunces, and the neutral and accent changes are part of the same token file. The theme cookie keeps `light` and `dark`, and `system` is read as `system` only by the new code, so a revert of slice 2 leaves a `system` cookie that old code reads as dark.
**Risks**: the sunset orange and the red danger color are close, so errors must keep their icon and text. The light welcome gradient has been checked only by contrast numbers, so it needs an eyes on check. People with no saved choice move from dark to their device setting on release.

## Consequences

**Positive**:
- One set of tokens and fonts carries the whole look, so later features inherit it.
- The first visit is warmer and the Settings list is easier to scan on a phone.
- The app follows the phone's light or dark choice.

**Negative / tradeoffs**:
- This replaces the violet palette of spec 0004 and 0012, the Fraunces and Geist fonts, the single page Settings of spec 0016 and its `#invite` and `#install` anchors, and the dot in the wordmark.
- The backgrounds went from violet, to the Figma's warm brown (2026-11-18), to plain grays (2026-11-18), and the accent from terracotta to sunset orange with a new welcome screen (2026-11-19). The palettes described in specs 0004 and 0012 no longer match the app, and the Figma's warm colors and welcome photo are not followed on purpose.
- Many screens change at once, so the walk at eight widths is large.
- The Hearth no longer opens with a greeting or the date, and the Moment page and New Moment hide both bars on phones, so those screens depend on their own back arrow.
- The light theme went from near white to soft gray with a deeper orange accent, and corners got rounder, so specs 0004 and 0012 differ again.
- Leaving the Figma extras out means some Figma screens (Privacy and sharing, photo picker, Saved, Drafts) have no matching screen in the app.

**Neutral**:
- Features 18 (dropped) and 25 (nav shape) are kept as built. Features 20, 21, 22 and 23 still exist; 20 is now mostly covered here, and 22 is the polish pass after this one.
- People without a saved theme choice start following their device setting.

## Follow-up

- [ ] Scope: mark feature 20 (Profile and Settings) as covered by this spec once it is built, and note that 22 runs after 27.
- [ ] Figma items left out for later, each its own row if you want them: Saved, Drafts, Bio, photo avatars, privacy toggles, blocked people, Google and Apple sign in, notification filters, filter chips on the Hearth, Open email app, a custom photo library.
- [x] Change the dark background (done: warm brown first, then plain grays, 2026-11-18).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
