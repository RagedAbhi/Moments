# 0019. Redesign the album look

**Date**: 2026-11-25
**Status**: Accepted

## Summary

Moments gets a new shape and look, built on the `version2` branch: the Hearth is now the Album, the phone tab bar has five places (Album, Journal, New Moment, Circle, You), and New Moment and Search open as sheets over the page you were on. Search looks across your Moments, places and people as you type. Every page change moves in one quiet way, and the theme is the warm Amber glow in light and dark. This spec documents what was built. It replaces the phone bar and the terracotta look of spec 0018, and it settles the Lifeline question (the Journal covers your own timeline only).

## Context

The Figma look of spec 0018 left the app with three tabs (Hearth, a raised plus, Circle), a profile reached from the top bar, and Settings in the profile. Moments you shared long ago were reachable only by scrolling the Hearth, and there was no way to find a Moment by a word, a place or a month. The look also felt like a template, with boxes and a flat dark surface.

The work was done as a design test on `version2`, in a run of commits: a first album look, a Polaroid Ink try that was reverted, then Amber glow. This record was written after the build, from the code and the commit history. The engineer did not give their own account of the alternatives or the tradeoffs, so those parts are inferred and marked as such.

## Requirements

**User stories**:
- As a member of a Circle, I want to reach my Moments by date so that I can scroll through my own timeline.
- As a member of a Circle, I want to search by word, place or person so that I can find a Moment without scrolling.
- As a member of a Circle, I want New Moment and Search to open over the page I was on so that I do not lose my place.

**Acceptance criteria**:
- **AC-1**: The phone tab bar shows five places in order: Home (`/`; called Album when this was built, renamed 2026-11-26), Journal (`/journal`), New Moment (`/new`, the raised middle tab), Circle (`/circle`) and You (`/profile`). Notifications stay the bell in the top bar. Wide screens show You as the picture at the top right.
- **AC-2**: The Album opens with one line: "N new Moments from your Circle this week" (the count is Moments others shared with you in the last 7 days), (changed 2026-11-26: with no new Moments the line is left out, it no longer says "Nothing new from your Circle this week"). Once Upon Today shows below it when there is one, then a small LATEST marker above the feed. An empty Home says "Home is empty" (it said "Your Album is empty" until 2026-11-26) with a New Moment button.
- **AC-3**: The Journal lists every Moment you are in, newest first, under a year heading with a Moment count, then month headings (a Moment dated only by year sits under "Sometime in YYYY", after that year's months; a month only Moment sorts last in its month). Each row shows the day and weekday, a cover photo (or a quote tile for words only), the title, the place and who was there. An empty Journal says "Your Journal is empty".
- **AC-4**: New Moment and Search open as sheets over the page you were on, through intercepted routes in the `@modal` slot. Search covers the whole screen; New Moment leaves a strip of the page showing. Closing slides the sheet down, then goes back in history. Opening `/new` or `/search` directly shows the same screen as a full page.
- **AC-5**: Search starts at 2 typed characters and shows up to 6 Moments, 4 places and the matching people. A Moment matches on its title, story, place or date words ("2026", "november", "nov"), or through an Echo, in which case the row shows who wrote it and the words. Every typed word must start a word in the text. Only Moments you are a Companion in are ever searched.
- **AC-6**: `/api/search` answers 401 when signed out, an empty result for a query over 100 characters, 429 when the per person limit is passed, and never logs the query.
- **AC-7**: Every signed in page change moves through one animation: a quiet fade with a small rise by default, a slide forward when opening a Moment, a slide back on Back, a crossfade between tabs, and a slide up and down for sheets. Reduced motion turns movement off.
- **AC-8**: The theme is Amber glow in both light and dark: a warm halo behind the top of each page, frosted glass for small floating controls, an ember near the tab bar, and warm light on titles, the accent, icons, dots and photos. Both themes pass the contrast test in `src/app/tokens.test.ts`. The theme choices (light, dark, use device setting) and the ink reveal of spec 0015 still work.
- **AC-9**: The Circle page, Journal, Search and the Album share the same look, with open posts and plain lists instead of boxes. Every current action (like, Echo, request, accept, share, delete) works as before.
- **AC-10**: The tab bar, the sheets and Search work at 360 to 430 wide on a phone and keep their desktop layouts from 768 up.

## Options considered

(Inferred from the commit history. The engineer did not list the alternatives they weighed.)

### Option 1: Keep the Figma look of spec 0018 and add Search and a timeline to it

Add a Journal page and a search box to the three tab layout.

**Pros**:
- No second look to maintain; spec 0018 stays true.

**Cons**:
- Five places do not fit a bar built around three tabs and a raised plus.
- Does not give New Moment and Search their own sheet.

### Option 2: Album look with the Polaroid Ink theme

A grey table, white frames and black and white ink.

**Pros**:
- Strong, distinct identity.

**Cons**:
- Tried and reverted (commits 99586e7 and 5e60ab0); it read as cold for a family app.

### Option 3: Album look with the Amber glow theme (chosen)

The five place bar, sheets, search and one motion system, in a warm amber light.

**Pros**:
- Keeps the warmth of a family album and gives a quiet, consistent feel.

**Cons**:
- Replaces the 0018 palette and bar, so 0018 is partly out of date.
- The glow effects add CSS (`glow-*`, halo, ember) that every new screen must use to match.

## Decision

**Chosen option**: Option 3: Album look with the Amber glow theme

Ship the five place bar, the `@modal` sheets, the Search screen, the Journal, the page motion and the Amber glow theme as the app's look, replacing the phone bar and palette of spec 0018.

The page is called **Journal** for now, and the name may change in future. It is the "Journal" in the tab bar, the page title and the empty state. The tab icon is the Lifeline icon.
## Rationale

The Figma bar had room for three places, and the Moments that matter most, your own past ones, had no home besides the feed. A fifth tab for the timeline and a sheet for search meant the bar had to change, which is why a palette change came with it rather than as a separate piece. Amber was kept over Polaroid Ink because Polaroid Ink was tried and reverted, and the engineer chose to keep Amber. Search runs in memory over one indexed read (family scale, hundreds of Moments each), because a search index would be a new service for a small trusted group.

## Feature design

**Data model sketch**: no change. No new collection or field. The Journal reads the existing `listLifeline`, and Search reads `Moment` (by `companionIds`) and `Echo`.

**API surface**:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/search` | GET | `q` (string, up to 100 characters) | `{ moments, places, people }` | session cookie | 401 signed out, 429 limit, empty result for over 100 characters |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Album opening line | count of new Moments | `countNewFromCircle(viewer.id, 7)`: Moments you are in that someone else shared in the last 7 days |
| Journal | rows, years, months | `listLifeline(viewer.id, viewer.id)` turned newest first; grouping from each Moment's `eventDate` (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`) |
| Journal row "with ..." | names | the Moment's Companions; you show as "you", up to 2 names then "and N more", "just you" when alone |
| Search result | Moments, places, people | `searchAll(viewerId, query)`; Moments from `Moment.find({ companionIds })` (up to 2000 read, 6 shown); places grouped from those Moments (4 shown); people from `searchPeople` |
| Search rate limit | allowed or not | `consumeRate(searchKey(viewer.id), THROTTLE.searchesMax)` |
| Tab bar order and labels | places | `NAV` in `src/components/shell/nav.ts` |
| Page title and back arrow | title, back target | `PAGES` in `src/components/shell/top-bar-title.tsx` (`/journal` is "Journal", `/search` is "Search" with back to `/`) |
| Page motion direction | which animation | the link's `transitionTypes` (`nav-forward`, `nav-back`, `tab`, `sheet-up`, `sheet-down`), default `page` |

**Key invariants**:
- Search only reads Moments where you are a Companion, so a result can never show something you could not open.
- The query is never logged. The search limit is per person.
- A sheet and its full page are the same screen content (`new-moment-content.tsx`, `search-content.tsx`).
- Closing a sheet goes back in history, so the phone back gesture and the address bar match what you see.

**Security model**: no new access rule. Every page and the search route call `verifySession` or `getCurrentUser`. Search shares the privacy rule of the Hearth (Companions only).

**Configuration required**: none. `THROTTLE.searchesMax` is in `src/lib/data/rules.ts`.

**Critical test scenarios**:
- Search finds a Moment by title, place, month word and by an Echo, and never returns a Moment you are not in, verifies **AC-5**
- A signed out request gets 401, the 31st request in the window gets 429, verifies **AC-6**
- The Journal groups by year and month, puts year only Moments last, and shows the empty state, verifies **AC-3**
- The tab bar shows five places in order, verifies **AC-1**
- Both themes pass the contrast test, verifies **AC-8**

## Build plan

All of these are built on `version2`. The last one is open.

1. Five place tab bar, Album opening line and the Journal page, satisfies **AC-1**, **AC-2**, **AC-3** (built)
2. `@modal` sheets for New Moment and Search, and the `Sheet` component, satisfies **AC-4** (built)
3. Search data function, `/api/search` and the Search screen, satisfies **AC-5**, **AC-6** (built, `search.test.ts`)
4. `PageMotion` and `template.tsx`, satisfies **AC-7** (built)
5. Amber glow tokens in light and dark, and the contrast test, satisfies **AC-8** (built)
6. Circle page in the album look, open posts and plain lists, satisfies **AC-9** (built)
7. The walk at eight widths in both themes, text zoom and a keyboard pass, satisfies **AC-10** (open)

## Consequences

**Positive**:
- Your own past Moments have a home, and any Moment can be found by a word, a place or a month.
- Search and New Moment keep your place on the page.
- One motion system and one theme feel consistent.

**Negative / tradeoffs**:
- Spec 0018 is partly out of date: its three place bar, its terracotta palette and its note that Settings is in the tab bar. Its other parts (Settings sub pages, Edit profile, welcome page) still apply.
- Search reads up to 2000 Moments in memory per request. That is fine at family scale and would need an index if a person had far more.
- The look is marked "design test" in code comments. Those comments should go once the look is kept.

**Neutral**:
- The Journal covers your own timeline only. A friend's shared Lifeline (Moments you both were part of, from feature 9) is not built and stays planned.
- Avatars gained two small sizes (20 and 32).

## Follow-up

- [ ] Walk the app at eight widths in both themes, at text zoom, and with the keyboard (AC-10), then run `/check verify redesign the album look`.
- [ ] The Journal name may change in future. Keep the name in one place where possible (`NAV` and `PAGES`).
- [ ] Mark spec 0018 as partly superseded by this one for the tab bar, the palette and the Settings note (a later `/architect` pass on 0018).
- [ ] Update feature 9 (Lifeline) in the scope: the own timeline is the Journal, and only the friend's shared Lifeline remains.
- [x] The tab bar has its own view transition name (`tab-bar`, in `globals.css`) so it stays put and does not blink while a page slides (2026-11-26). Its glass blur had nothing behind it for a moment, because the page is lifted out into its own layer. Not yet seen in a browser.
- [ ] Remove the "design test" comments from the code once the album look is confirmed.
- [ ] Ask the engineer for their own account of the alternatives and tradeoffs, since this record infers them from the history.
