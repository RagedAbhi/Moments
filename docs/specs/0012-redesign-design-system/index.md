# 0012. Quiet warm design system and a compact top bar

**Date**: 2026-11-13
**Status**: In Progress

## Summary

Moments keeps its chocolate brown and terracotta look but becomes calmer: new palette values for both themes, flatter surfaces with soft shadows instead of glows, smaller corner radii, one clean type scale, and a compact top bar with a thin active marker. A few shared parts are added (a dropdown menu, a sheet handle on the bottom sheet) and the rest are restyled in place. Token names stay the same, so most screens change look without code changes. The mobile tab bar layout, the Hearth, the composer and the other screens are separate features that build on this one.

## Requirements

**User stories**:
- As a family member, I want the app to feel quiet and spacious so that the photos stand out and I enjoy opening it.
- As someone on a laptop, I want a slim top bar with Hearth, Circle, Notifications and Settings in the middle, so that I always know where I am and can start a New Moment in one click.
- As an older relative, I want text that is easy to read in both themes, so that nothing is hard to see.
- As the builder, I want one set of tokens and parts, so that features 16 to 22 look right without new design choices.

**Acceptance criteria** (the contract, each independently checkable):
- **AC-1**: Colors are tokens in `src/app/globals.css` for both themes, with the same token names as spec 0004 (`--background`, `--card` = Surface, `--raised` = Elevated surface, and so on) and these values. Dark: background `#191511`, card `#241D18`, raised `#30251E`, foreground `#F3EADF`, muted `#B7A99A`, accent `#E58C61`, border `#40352C`, success `#829782`. Light: background `#FAF9F6`, card `#FFFFFF`, raised `#F3F0EA`, foreground `#25211D`, border `#EAE5DE`, and the three light values that differ from the brief, accent `#AE4F27`, muted `#6B635A`, accent hover `#963F1D`, so the contrast test passes. `--material` and `--glow` are removed. No component hard codes a color.
- **AC-2**: The contrast test from spec 0004 AC-2 passes with its thresholds unchanged (4.5:1 for text pairs, 3:1 for `border-strong` and the focus ring) for both themes on `background`, `card` and `raised`. A new pair is added: `muted` on `raised`. Text on the accent button is dark (`#191511`) in dark theme and white in light theme.
- **AC-3**: Brand and big headings (`h1`, `h2`, Moment titles, the wordmark) use Fraunces at weight 500. Interface text uses Geist. The scale is tokens: display 2.25rem, h1 1.75rem, h2 1.375rem, h3 1.125rem (sans, 600), body 1rem/1.6, small 0.875rem, meta 0.8125rem, caption 0.75rem. Weights used are 400, 500 and 600 only. Text inputs stay at 16px or more.
- **AC-4**: Radii are `--radius-sm` 6px, `--radius-md` 10px, `--radius-lg` 14px, `--radius-xl` 20px (sheets, top corners only). Icons come in three sizes (16, 20, 24px, default 20) with one stroke width. Surfaces use two elevation tokens, `--elevation-1` (cards on hover, menus) and `--elevation-2` (dialogs, sheets): a soft shadow in light theme, a tone step plus a thin shadow in dark theme. No glow, gradient fill or blur is used on any surface. Overlays (dialogs, sheets, toasts, menus) use `--card` plus `--elevation-2`, so they never sit darker than the page in light theme; `--raised` is for wells and hover fills only (in dark theme a card hovers from `card` to `raised`). In light theme cards keep a 1px `--border` edge. Focus on fields and cards is the shared 2px accent outline with a 2px offset, plus `border-accent` on inputs, replacing the old glow focus.
- **AC-5**: `Button` keeps its variants (primary, quiet, ghost, danger) and its icon only form, restyled: hover changes the fill only, press scales to 0.98, and default, hover, focus, disabled and busy states are visible. Every tappable control is at least 44px by 44px.
- **AC-6**: `Field`, `TextArea`, `DateField`, `PickerField`, `Banner`, `TextLink`, `ProgressBar`, `Skeleton` and `EmptyState` are restyled on the new tokens with all their current states and messages. `EmptyState` has no border or card. `Skeleton` is a quiet tone block whose shimmer stops under reduced motion.
- **AC-7**: `Avatar` adds a 64px size beside 28, 36 and 48. Color and initials rules are unchanged.
- **AC-8**: A `DropdownMenu` exists. It opens from a trigger button, closes on outside click, on Escape (focus returns to the trigger), on Tab and when an item is chosen. Enter, Space and ArrowDown open it and focus the first item. ArrowUp, ArrowDown, Home and End move between items. It uses `role="menu"` and `role="menuitem"`, supports link, button and form items, has a destructive item style, and stays inside the viewport.
- **AC-9**: `Dialog` keeps every behavior from spec 0004 AC-13 (focus trap, Escape, click outside, one at a time). On desktop it fades in with a slight scale (about 0.98 to 1). On phones it is a bottom sheet with a small grab handle, top corners at `--radius-xl`. The handle is always in the markup and hidden from 768px up by CSS; the wide photo viewer sheet has none. `Toast` is restyled with no behavior change.
- **AC-10**: The desktop top bar (768px and up) is sticky, 64px high, has a solid `--background` fill (no blur) and a 1px `--border` bottom edge. It has three zones: the wordmark on the left, Hearth, Circle, Notifications and Settings centred, and New Moment plus the avatar menu on the right.
- **AC-11**: Nav items have no pill or filled background. The active item shows a 2px accent line on the bar's bottom edge under it and full strength text. Inactive items are `--muted` and go to `--foreground` on hover. From 1024px up an item shows its icon and its label. From 768 to 1023px it shows the icon only, with the label as its accessible name and a tooltip title.
- **AC-12**: The Circle and Notifications badges stay (counts hidden at 0, `9+` above 9, accessible name carries the real count) but are small: a 16px high accent chip at the corner of the icon, not a large bubble.
- **AC-13**: New Moment is a primary `Button` in the top bar with a plus icon and its label. The avatar menu trigger is a 36px `Avatar` inside a 44px target. Its menu holds Settings, two radio style items (Dark, Light, with `aria-checked`, using the same `apply` and `setTheme` as `ThemeToggle`) and Sign out, all reachable with the arrow keys. If there is no signed in user, no menu renders. New Moment is a link styled as the primary button (`<Link className={buttonClass("primary")}>`) and keeps `aria-current="page"` on its own page. Below 1024px it is icon only, like the centre items. The menu header shows the person's display name and username. Sign out uses the existing `signOut` action.
- **AC-14**: Below 768px the top bar is a 56px header with the wordmark only, and the existing tab bar keeps its items but loses the blur and translucent fill (solid `--background`, top border). Everything else about phone navigation belongs to feature 18.
- **AC-15**: Content widths: `feed` is 43rem, `page` (the top bar and wide pages, was `gallery`) is 72rem, `narrow` and `wide` are unchanged. Page side padding stays 16px on phones and 24px from 768px.
- **AC-16**: Every existing screen (sign in, sign up, reset, verify, Settings, Hearth, Moment, New Moment, Circle, Notifications, install banner) still works and passes its tests with the new tokens. No behavior, data or route changes. Remaining uses of the old glow and material tokens are replaced.
- **AC-17**: The theme color meta tag, the inline theme script, the installed app status strip, `scripts/make-icons.ts`, `src/app/icon.svg` and the email styles use the new values wherever the old ones were hard coded: backgrounds `#191511` (dark) and `#FAF9F6` (light), email text `#25211D`, secondary email text `#6B635A`, email accent `#AE4F27`. The app icons are rebuilt with `pnpm icons:build`.
- **AC-18**: `/styleguide` shows the new tokens, type scale, every restyled part, the `DropdownMenu`, the sheet with its handle and the top bar, in both themes.
- **AC-19**: The top bar, menu and styleguide work at 1440, 1280, 1024, 768, 430, 390 and 375px wide in both themes with no sideways page scroll, and stay usable at 200% text zoom.

## Decision

**Chosen option**: Option 1: Retune the existing tokens and kit in place

Keep spec 0004's token names, theme mechanics and component structure, change the values and the look in `globals.css` and the kit, add `DropdownMenu`, and rebuild only the top bar and its nav links.

**Implementation skills**: `tailwind-css-patterns` (`.agents/skills/tailwind-css-patterns/`) · `vercel-composition-patterns` (`.agents/skills/vercel-composition-patterns/`)

Follow the Next 16 docs in `node_modules/next/dist/docs/` for fonts, `cookies()` and client components.

### Decisions made with you

- **Contrast**: the light theme keeps AC-2 by darkening your light accent and secondary text (accent `#AE4F27`, muted `#6B635A`). Your values `#D98259` and `#827A71` reached only 2.7:1 and 4.0:1.
- **Button text**: dark in dark theme (`#191511` on `#E58C61`, 7.1:1). White in light theme (white on `#AE4F27`, 5.3:1). A dark label on the darkened light accent would fail, so the single dark label rule was not possible in light.
- **Interface font**: Geist stays (no new download).
- **Avatar menu**: Settings, theme toggle, Sign out. A Profile entry waits for feature 18.
- **Dropdown**: the browser Popover API plus our own keyboard handling, no new package.
- **Bars**: solid with a thin border, no blur.
- **Bottom sheet**: the existing `Dialog` gains the handle. Swipe to dismiss waits for feature 18.

### Tokens

Same names as spec 0004. Values below replace the ones in its table.

| Token | Dark | Light |
|---|---|---|
| `--background` | `#191511` | `#FAF9F6` |
| `--card` | `#241D18` | `#FFFFFF` |
| `--raised` | `#30251E` | `#F3F0EA` |
| `--foreground` | `#F3EADF` | `#25211D` |
| `--muted` | `#B7A99A` | `#6B635A` |
| `--border` | `#40352C` | `#EAE5DE` |
| `--border-strong` | `#8A7B6C` | `#8A7A6A` |
| `--accent` | `#E58C61` | `#AE4F27` |
| `--accent-hover` | `#F09A72` | `#963F1D` |
| `--accent-foreground` | `#191511` | `#FFFFFF` |
| `--danger` | `#FF8C80` | `#A3261B` |
| `--danger-foreground` | `#191511` | `#FFFFFF` |
| `--success` | `#829782` | `#2F6B3A` |
| `--elevation-1` | `0 1px 0 rgb(0 0 0 / 0.35)` | `0 1px 2px rgb(37 33 29 / 0.06), 0 2px 8px rgb(37 33 29 / 0.05)` |
| `--elevation-2` | `0 8px 24px rgb(0 0 0 / 0.45)` | `0 8px 24px rgb(37 33 29 / 0.12)` |

`--scrim`, `--on-scrim` and `--avatar-1` to `--avatar-6`, `--avatar-text` keep their values, except `--avatar-text` in light becomes `#25211D` (still above 10:1 on every tint). Contrast values computed for the table: every text pair passes 4.5:1 and `border-strong` passes 3:1 on all three surfaces in both themes. The lowest margins are light accent on raised (4.68:1) and dark success on raised (4.75:1). The test is still the judge: adjust a value, never a threshold.

### Component and shell changes

- **Radii and spacing**: radii as AC-4, the 4px spacing scale stays.
- **Type**: scale tokens as AC-3, including `--text-meta` (0.8125rem) and `--text-base--line-height: 1.6`. `h1` and `h2` keep the base styles in `globals.css`, weight 500; `h3` stays sans at 600. Existing `font-medium` uses map to weight 500.
- **Tab bar height**: `--tabbar-height` is unchanged until feature 18 reshapes the tab bar.
- **Elevation**: `.press` scale becomes 0.98. `MomentCard` and other users of `shadow-glow` use `--elevation-1` on hover instead.
- **`DropdownMenu`** (`src/components/ui/dropdown-menu.tsx`, client): the panel is a `popover="auto"` element opened by a trigger button with the `popovertarget` attribute (not a click handler, which avoids the reopen bug when a press on the trigger light dismisses the panel), which gives outside click, Escape, focus return and top layer stacking. The panel resets the browser default (`inset: auto; margin: 0`). On `toggle` open it measures the trigger with `getBoundingClientRect` and sets `top` and `left` or `right` so the panel stays 8px inside the viewport, then focuses the first item. A window resize or scroll closes it. Keyboard handling is ours (AC-8). If the Popover API is missing, the component renders a plain link to Settings after mount (server and first client render both show the button, then `useSyncExternalStore` swaps, so there is no hydration mismatch). Items: `DropdownItem` (link or button, `tone="danger"` for destructive) and `DropdownForm` (wraps a form action button such as Sign out). A `DropdownLabel` shows the heading block.
- **Top bar** (`src/components/shell/top-bar.tsx`): from 768px a three column grid `grid-cols-[1fr_auto_1fr]` so the centre stays centred. `NavLinks` `top` variant no longer renders New Moment itself; the primary action moves to the right zone. The nav list for the centre is Hearth, Circle, Notifications, Settings, in `nav.ts` order and filtered by `enabled` (so `Lifeline` stays out). The active line is an absolutely positioned 2px element at the bottom of the link, which sits on the bar's bottom border (the bar has no bottom padding). Items are 64px tall and as wide as their content.
- **Avatar menu** (`src/components/shell/user-menu.tsx`, client): receives `{ id, displayName, username }` and renders the `Avatar` trigger and `DropdownMenu`. `AppLayout` passes `user={getCurrentUser()}` and `AppShell` receives it as a promise (`user`) like `badges` and reads it inside its own `Suspense`, with the avatar placeholder as fallback, so pages are not held up.
- **Tab bar**: drops `bg-material`, `backdrop-blur-*` and `shadow-lg` for `bg-background` plus a top border, and no shadow. Its items and the New Moment circle stay as they are until feature 18.
- **Dialog and sheet**: desktop entry `opacity 0 to 1` and `scale(0.98) to 1`; phone entry unchanged (slides up) with a 36 by 4px `--border-strong` handle centred at the top of the sheet. Radius `--radius-lg` on desktop and `--radius-xl` top corners on phones.

## Feature design

**Data model sketch**: none. No database change. The theme cookie keeps its name and values.

**API surface** (no new endpoints). The avatar menu uses two existing actions:
| Action | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `signOut` (`src/app/actions/auth.ts`) | POST via form | none | ends the session and redirects to sign in | signed in | none new |
| `setTheme` (`src/app/actions/theme.ts`) | POST via form or call | `theme`: `"light"` or `"dark"` | sets cookie | public | invalid value ignored |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Avatar menu | display name, username, avatar color and initials | `getCurrentUser()` in `src/lib/session.ts` (`id`, `displayName`, `username`), passed from `AppLayout`; avatar rules in spec 0004 |
| Top bar | active item | `usePathname()` (exact match for `/`, prefix for others), as today |
| Top bar | badge counts | `getNavBadges()` in `src/lib/nav-badges.ts` (specs 0005 and 0011), as today |
| Top bar | which items show | `NAV` entries with `enabled: true`, minus the `primary` entry which moves to the right zone |
| Top bar | label shown or hidden | CSS at the 1024px breakpoint (labels `hidden lg:inline`), `aria-label` always present |
| Theme toggle in menu | current theme | `data-theme` on `<html>`, through the existing `ThemeToggle` (`useSyncExternalStore`) |
| Dropdown panel position | top, left or right | `getBoundingClientRect()` of the trigger and `window.innerWidth` at open time |
| Theme color meta | `#191511` or `#FAF9F6` | constants in `src/lib/theme.ts`, which also feed the inline script |
| Status strip in installed app | `#191511` | the same constant, written into `globals.css` |

**Key invariants**:
- Components use token classes only. No hex value outside `globals.css`, `src/lib/theme.ts` and the email styles.
- Every interactive element has a focus ring (2px accent, 2px offset) and a 44px target. The nav item active line is decoration; `aria-current="page"` carries the meaning, and the text is also stronger, so color is not the only cue.
- Both themes define the same token keys (existing test).
- One dropdown menu is open at a time (`popover="auto"` closes others).
- No surface uses a gradient, blur or glow. The one allowed gradient is the existing Moment photo placeholder (spec 0004 AC-15a).

**Security model**: no new data or permissions. The menu only shows the signed in person's own name and username, from the session. Sign out uses the existing action, which never logs tokens.

**Configuration required**: none.

**Edge cases**:
- Long display names truncate with an ellipsis in the menu header and never widen the panel past 16rem.
- Menu near the right edge: the panel aligns to the trigger's right edge and stays inside the viewport. Near the bottom on a short window it can scroll (`max-height: calc(100dvh - 5rem)`).
- Badge count loads late: the nav shows without a count first, as today.
- A page with an unknown path part (Moment id): nav items show without the active line until the path is known, as today.
- JavaScript off: nav links still work. The menu needs JavaScript, so Settings stays in the centre nav and Sign out stays in Settings. The Popover trigger without JavaScript does nothing.
- Old browsers without the Popover API (before Safari 17, Chrome 114): not supported, which fits the family's devices (iOS 17 and later). If the API is missing, the trigger is a plain link to Settings.
- Reduced motion: the dialog scale, skeleton shimmer and press scale are off, as spec 0004 AC-14 already requires.
- 200% zoom: page zoom moves the breakpoints, so the layout follows the narrower rules. For text only zoom, New Moment and the centre items are icon only below 1024px, so the bar does not overflow.

**Critical test scenarios** (each maps to an acceptance criterion):
- Contrast test parses the new token values and passes all pairs including `muted` on `raised`, verifies **AC-1**, **AC-2**.
- Tokens in both themes have the same keys and no `--material` or `--glow`, verifies **AC-1**.
- `Button` primary label color is dark in dark theme and white in light theme, verifies **AC-2**, **AC-5**.
- `Avatar` renders the 64px size and keeps `Maya Rao` to `MR`, verifies **AC-7**.
- `DropdownMenu` (with the Popover stub): the missing API fallback is tested separately and renders a Settings link after mount; ArrowDown on the trigger opens and focuses the first item; ArrowDown, ArrowUp, Home and End move focus; Escape closes and returns focus to the trigger; choosing an item closes it; a destructive item has the danger style, verifies **AC-8**.
- `Dialog` keeps its focus tests, and the sheet markup contains the handle, verifies **AC-9**.
- Top bar renders the four centre items and the New Moment button on the right, marks the current item with `aria-current="page"` and the active line, shows `9+` for 12 unread, hides a zero count, verifies **AC-10** to **AC-12**.
- User menu shows the display name and username, has Settings, a theme choice and Sign out as a form, verifies **AC-13**.
- Below 768px the tab bar has no `bg-material` or blur classes, verifies **AC-14**.
- Existing tests for sign in, Hearth, Moments, Circle, Notifications and install still pass, verifies **AC-16**.
- `theme.ts` constants equal the CSS values for the meta tag and status strip, verifies **AC-17**.
- Visual walk of `/styleguide` and the top bar at the seven widths in both themes, verifies **AC-18**, **AC-19**.

## Build plan

Approach is Skateboard: first the base that every screen already runs on, then the new parts, then the bar.

1. (built) Tokens: rewrite the color, radius, elevation, type and width tokens in `src/app/globals.css`, remove `--material` (including its `prefers-reduced-transparency` block) and `--glow`, swap their users to the elevation tokens, a solid fill or the shared focus outline (`field.tsx`, `moment-date-field.tsx`, `echo-composer.tsx`, `people-picker.tsx`, `moment-card.tsx`), replace the old `rounded-2xl` and `shadow-lg` uses in `app-shell.tsx`, `echo-composer.tsx` and `photo-tiles.tsx`, rerun `pnpm icons:build`, and update the hard coded background values in `src/lib/theme.ts`, the status strip and `src/emails/link-email.tsx`; satisfies **AC-1**, **AC-3**, **AC-4**, **AC-15**, **AC-17**.
2. (built) Contrast test: update expected tokens, make sure its block parser still finds both theme blocks, add `muted` on `raised`, add the no `--material`, no `--glow` and same keys checks; add a Popover API stub to `src/test/dom-setup.ts` (happy-dom lacks it); satisfies **AC-1**, **AC-2**.
3. (built) Base type: Fraunces weight 500 on `h1`, `h2`, the wordmark and Moment titles, the scale tokens, the font weights in use; satisfies **AC-3**.
4. (built) Core kit restyle: `Button` and `SubmitButton`, `Field`, `TextArea`, `DateField`, `PickerField`, `TextLink`, `Banner`, with `.press` at 0.98; satisfies **AC-2**, **AC-5**, **AC-6**.
5. (built) People and feedback parts: `Avatar` 64px size, `EmptyState`, `Skeleton`, `ProgressBar`, `Toast`; satisfies **AC-6**, **AC-7**, **AC-9**.
6. (built) `DropdownMenu` with its keyboard handling and tests; satisfies **AC-8**.
7. (built) `Dialog` fade and scale, the sheet handle and radii; satisfies **AC-9**.
8. (built) Top bar: three zone layout, `NavLinks` top variant without pills, the active line, icon only labels under 1024px, the small badge, the New Moment button on the right, `UserMenu`, `AppShell` and `AppLayout` passing the user promise, the 56px phone header and the flat tab bar; update `nav.test.tsx` (New Moment now lives in the right zone, and the render passes a `user`); satisfies **AC-10** to **AC-14**.
9. (tests pass, visual walk still to do) Walk every existing screen on the new tokens, fix anything that relied on the old look, run the full test suite; satisfies **AC-16**.
10. (built) `/styleguide`: show tokens, type scale, restyled parts, `DropdownMenu`, the sheet and the top bar in both themes; satisfies **AC-18**.
11. (tests built; the walk at seven widths is still to do) Component tests for the scenarios above, then a walk at 1440, 1280, 1024, 768, 430, 390 and 375px in both themes and at 200% text zoom; satisfies **AC-19**, **AC-10** to **AC-13**.

## Migration plan

**Strategy**: no migration needed. The tokens keep their names, so the change lands in place and every screen picks up the new look at once.
**Phases**:
1. Tokens, base type and test (build steps 1 to 3). The app looks new but nothing is rebuilt.
2. Kit and new parts (steps 4 to 7).
3. Top bar and shell (step 8), then the walk through every screen (step 9).
**Rollback**: revert the commit. There is no data, cookie or route change to undo.
**Risks**: a screen that mixed the old look with hard coded Tailwind values (for example `rounded-2xl` or `shadow-lg`) looks off next to the new tokens; step 9 finds these. The smaller radii may leave older Moment and Circle cards slightly out of step until features 16 and 19 restyle them.

## Consequences

**Positive**:
- Features 16 to 22 build on one set of tokens and parts, so they do not need new design decisions.
- The contrast test still guards both themes after the palette change.
- No new package and no data change.
- The center aligned top bar and avatar menu make Settings and Sign out easy to reach on a laptop.

**Negative / tradeoffs**:
- The light accent `#AE4F27` is darker than your brief's `#D98259`, so the light theme feels slightly deeper and less bright. This is the cost of keeping 4.5:1.
- The Popover API menu needs Safari 17 or newer and our own keyboard code, which we must keep correct.
- Until features 16, 18 and 19 land, some screens use the new tokens with old layouts and may look uneven.
- The phone tab bar loses its soft glass look now but is only fully redesigned in feature 18.

**Neutral**:
- Existing specs 0004 (tokens table, radii, shell and Dialog notes) and 0010 (top bar and widths) are partly superseded for the values and layout named here. Their behavior rules still stand.
- The cookie, the inline theme script design and the component test tooling are unchanged.
- Page fade, heart animation, theme color transition and other motion beyond the button press and dialog scale belong to feature 21.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Follow-up

- [ ] Mark spec 0004's token table, radii and top bar notes, and spec 0010's top bar and width notes, as partly superseded by this spec once it is built (a one line pointer at the top of each).
- [ ] Feature 18 decides swipe to dismiss for the bottom sheet and the Profile menu entry, and rebuilds the tab bar items.
- [ ] Feature 21 decides Framer Motion and adds the page fade and the theme color transition.
- [ ] Confirm the light accent `#AE4F27` looks right on real screens. A lighter value is possible only if the contrast test still passes on `#F3F0EA` (`#AE4F27` is already close to the limit at 4.68:1).
- [ ] `tailwind-css-patterns` conventions are not yet referenced in root `AGENTS.md` `## Rules`; they apply to every file in the project and belong at root level.
- [ ] Update `src/components/ui/AGENTS.md` and the shell context once built (new tokens, `DropdownMenu`, no `--material`).
