# 0004. A cozy dark room design system: tokens, a small component kit, and an app shell

**Date**: 2026-11-07
**Status**: Accepted

## Summary

Moments gets one design system that every screen uses: warm brown and terracotta colors, dark by default, with a light theme people can switch to. A small kit of shared parts (buttons, fields, cards, Moment card, photo frame, people circles, dialogs, toasts) and a page frame (a bottom tab bar on phones, a top bar on desktop) replace the placeholder styles from sign in. Serif headings give the family album feel, and sizes and colors meet WCAG AA (a common accessibility standard) so older relatives can read everything. The existing screens move onto the kit as part of this work, and a `/styleguide` page shows every part in both themes.

## Requirements

**User stories**:
- As a family member, I want Moments to feel like a warm, quiet photo album, not a busy social feed, so that I enjoy opening it.
- As someone on an iPhone, I want big, thumb friendly controls and navigation within reach, so that I can use it one handed.
- As someone who prefers a bright screen, I want to switch to a light theme and have it stay that way, so that I do not have to switch again.
- As the builder, I want one set of tokens and parts, so that Pin a Moment, the Hearth and later features look right without new design decisions.

**Acceptance criteria** (the contract, each independently checkable):
- **AC-1**: All colors, radii, shadows, motion timings and type sizes are defined once as tokens (named values) in `src/app/globals.css`, for both themes. No component hard codes a color value.
- **AC-2**: In both themes, every text and background token pair used by the kit has contrast of at least 4.5:1, and the strong border and focus ring tokens have at least 3:1 against the surfaces they sit on. An automated test reads the token values and fails if any pair drops below these ratios.
- **AC-3**: A visitor with no saved theme sees the dark theme on first paint, with no flash of the wrong theme on any page, including pages seen before signing in.
- **AC-4**: The theme toggle appears in Settings and on the sign in pages. Using it switches the theme at once, and the choice persists across reloads and later visits for one year. A missing or invalid saved value falls back to dark. With JavaScript off, a visitor always sees dark (the theme is applied by the inline script).
- **AC-5**: Headings and Moment titles use the serif (Fraunces); everything else uses Geist. Every text input is at least 16px so iPhone does not zoom on focus.
- **AC-6**: Button (primary, quiet, ghost, danger), text field, text area, date field, picker field, text link and banner each have visible default, hover, focus, disabled, busy and error states where they apply. Every tappable control is at least 44px by 44px. A banner never relies on color alone (it carries an icon and words).
- **AC-7**: Below 768px wide, the shell shows a bottom tab bar that respects the iPhone safe area and never covers page content. From 768px up, it shows a top bar instead. Content widths are `narrow` (28rem, forms), `feed` (42rem, the Hearth and a Moment) and `wide` (64rem).
- **AC-8**: The shell lists only destinations that exist. The current one is marked for screen readers (`aria-current="page"`). Adding a feature's destination is a one line change to a nav list.
- **AC-9**: A Moment card shows a 4:3 cover photo with a `+N` count when there are more photos, the title (at most two lines), the event date, the place when set, up to four Companion initial circles then `+N`, and a two line story excerpt when there is a story. The whole card is one link. A Moment with no photo, or a photo that fails to load, shows a gradient placeholder.
- **AC-10**: The photo frame can show a photo cropped to 4:3 (cards) or the whole uncropped photo (inside a Moment, up to 80% of screen height).
- **AC-11**: A person circle shows up to two initials from their display name, with a color that is the same for the same person everywhere, in both themes.
- **AC-12**: An empty state (title, text, optional action), a loading skeleton, and an upload progress bar (shows a file name and percent, and a failure state with a message) exist and are announced correctly to screen readers.
- **AC-13**: The dialog uses the native `<dialog>` element: it traps focus, returns focus to the opener, and closes on Escape and on a click outside. On phones the same dialog slides up as a bottom sheet. Toasts are announced politely (errors assertively), dismiss themselves after 5 seconds (8 for errors), pause while hovered or focused, and show at most three at once, above the tab bar on phones.
- **AC-14**: Transitions last 150 to 250 milliseconds. When the device asks for reduced motion, movement and animation are off, including the skeleton shimmer.
- **AC-15**: Sign in, sign up, forgot password, reset, verify email, Settings and the Hearth stub use the kit. The placeholder tokens and `src/components/auth/ui.tsx` are gone. Sign in behavior is unchanged and the existing tests still pass.
- **AC-15a**: The placeholder gradient for photo less Moments wraps around: `--avatar-6` pairs with `--avatar-1`.
- **AC-16**: A `/styleguide` page shows every token and part in both themes. It needs sign in and tells search engines not to index it.
- **AC-17**: Every kit part and the shell work at 360px, 768px and 1280px wide with no sideways page scroll, and stay usable at 200% text zoom.

## Decision

**Chosen option**: Option 1: Hand built kit on Tailwind tokens, themed with a cookie

One design system made of CSS tokens, a small hand written component kit in `src/components/ui`, and a shell in `src/components/shell`, with the theme chosen by a cookie that a tiny inline script applies before the first paint.

**Implementation skills**: `tailwind-css-patterns` (`.agents/skills/tailwind-css-patterns/`) · `vercel-composition-patterns` (`.agents/skills/vercel-composition-patterns/`)

For cookies and viewport, follow the Next 16 docs in `node_modules/next/dist/docs/`.

### Design direction

- **Mood**: cozy dark room. Dark is the lead theme; light is the same warm family, brighter. Hues come from the placeholder look already in the app (existing UI as the source).
- **Surfaces**: soft rounded cards, thin borders, one gentle shadow level. In dark, depth comes from a warm glow on hover and focus, not from shadows.
- **Photos are the hero**: the chrome stays quiet so the Keepsakes carry the color.

### Tokens

Defined in `src/app/globals.css`. Dark values sit on `:root` (the default). Light values sit on `:root[data-theme="light"]`. There is no `prefers-color-scheme` media query; the cookie decides. Both blocks also set `color-scheme` so native controls (date pickers, scrollbars) match.

| Token | Dark | Light | Used for |
|---|---|---|---|
| `--background` | `#1a1410` | `#faf6f0` | page |
| `--card` | `#251d17` | `#ffffff` | cards, fields, tab bar |
| `--raised` | `#2e251d` | `#ffffff` | dialogs, sheets, toasts |
| `--foreground` | `#f3ebe1` | `#2b2118` | text |
| `--muted` | `#b3a595` | `#6f6256` | secondary text |
| `--border` | `#3d3228` | `#e4d9cc` | dividers, card edges (decoration only) |
| `--border-strong` | `#7d6e5f` | `#8a7a6a` | field outlines, anything that marks a control |
| `--accent` | `#e08a5f` | `#b4532a` | buttons, links, focus ring, active tab |
| `--accent-foreground` | `#1a1410` | `#ffffff` | text on accent |
| `--danger` | `#ff8c80` | `#a3261b` | errors |
| `--success` | `#7fcf8d` | `#2f6b3a` | success |
| `--accent-hover` | `#f0a07a` | `#9a4322` | hover on accent surfaces and links (no opacity tricks) |
| `--danger-foreground` | `#1a1410` | `#ffffff` | text on a danger button |
| `--scrim` | `rgb(0 0 0 / 0.6)` | `rgb(0 0 0 / 0.6)` | chip behind text that sits on a photo |
| `--on-scrim` | `#ffffff` | `#ffffff` | text on the scrim |
| `--glow` | `rgb(224 138 95 / 0.28)` | `rgb(180 83 42 / 0.22)` | hover and focus halo, the one shadow level |
| `--avatar-1` to `--avatar-6` | `#8a4b2f` `#5d6b3a` `#3f6670` `#6b4a73` `#7a5f2a` `#4d5d7d` | `#f0c9b3` `#d3dcb0` `#bcd8dd` `#dcc7e0` `#ecdba6` `#c6d0e6` | person circles; also the Moment placeholder gradients |
| `--avatar-text` | `#f3ebe1` | `#2b2118` | initials |

These are starting values. The contrast test (AC-2) is the judge: if a pair fails, adjust that value, not the threshold. The two new hover values are untested guesses for the same reason.

**Contrast test pairs** (both themes): `foreground`, `muted`, `accent`, `danger`, `success` on `background`, `card` and `raised` (4.5:1); `accent-foreground` on `accent` and on `accent-hover`; `danger-foreground` on `danger`; `on-scrim` on the scrim composited over black and over white (4.5:1 in the worse case); `avatar-text` on each `avatar-1` to `avatar-6`; `border-strong` and `accent` (the focus ring) on `background`, `card` and `raised` (3:1). `glow` is skipped. Avatar fills against the card are decoration; the initials carry the meaning.

### Settled details (from the cross check)

- **Hover and disabled**: hover uses tokens (`--accent-hover` for primary and links; quiet and ghost buttons use `--border` as a background wash). Disabled uses `--muted` text and `--border` fill and is exempt from contrast rules.
- **Banner**: `--card` background, a 1px border and icon in the tone color, text in `--foreground`. No alpha tint.
- **`AvatarStack` overflow chip**: `--card` background, `--muted` text, `--border` outline.
- **Hash**: FNV-1a 32 bit over the id string, in `src/lib/hash.ts`, used for avatars and placeholders.
- **Initials**: split on whitespace; take the first `\p{L}` letter of each of the first two words (`Array.from`, so Unicode safe); `toLocaleUpperCase`; if no letters, `?`.
- **Icons**: inline SVG components in `src/components/ui/icons.tsx`. `nav.ts` types `icon` as a component reference.
- **Dark variant**: `@custom-variant dark` keyed on `data-theme`, so Tailwind `dark:` follows the toggle and not the operating system. Light tokens match `:root[data-theme="light"], [data-theme="light"]` and dark tokens match `:root, [data-theme="dark"]`, so a subtree can force a theme (the styleguide shows two panes side by side).
- **Fonts**: Fraunces as a variable font (weight and `opsz` axis) through `next/font/google`, variable `--font-fraunces` mapped to `--font-serif`. The type scale reuses Tailwind's default sizes, which match the scale above, exposed as `--text-*` aliases so AC-1 holds.
- **Nav today**: Hearth (`/`) and Settings (`/settings`) are enabled. On phones Settings is a tab. Sign out moves into Settings. The `/styleguide` nav preview is just that page rendering the full list with every `enabled` forced on; `nav.ts` has no flag.
- **Shell attachment**: a route group `src/app/(app)/layout.tsx` wraps the signed in pages and holds `AppShell`; URLs do not change. Public pages stay outside it.
- **Toggle**: renders from `data-theme` through `useSyncExternalStore` (server snapshot `dark`), buttons use `aria-pressed`, labels "Dark" and "Light". It sits in an "Appearance" section of Settings and, compact, in `AuthShell`.
- **Toast placement**: bottom right on desktop; above the tab bar (bar height plus safe area plus 8px) on phones. `show` takes an optional `id`; a toast with an id already showing is replaced, not duplicated.
- **`MomentCard` props**: `{ id, title, eventDate, place?, story?, photoUrl?, photoCount, companions: {id, displayName}[], href }`. Link target is `/moments/[id]`, to be built by Pin a Moment. The companion `+N` is the count beyond the first four shown, counting everyone the caller passes in.
- **Screen reader behavior**: `Skeleton` is `aria-hidden` inside a container with `aria-busy="true"` and visually hidden "Loading…" text. `ProgressBar` uses `aria-valuenow`, the file name as its label, and `role="alert"` on failure. `PickerField` announces the selected count in a polite live region.
- **Component test tooling**: add `happy-dom` and `@testing-library/react` as dev packages; vitest includes `*.test.tsx` with the DOM environment set per file. `showModal` is stubbed in tests if happy-dom lacks it.

- **Radius**: `--radius-sm` 8px (chips), `--radius-md` 12px (fields, buttons), `--radius-lg` 16px (cards), `--radius-xl` 24px (sheets), full for circles.
- **Spacing**: Tailwind's default 4px scale, used as is. No custom spacing tokens. Page side padding 16px on phones, 24px from 768px.
- **Type scale** (serif = Fraunces, sans = Geist): display 2.25rem serif · h1 1.875rem serif · h2 1.5rem serif · h3 1.25rem sans semibold · body 1rem/1.6 · small 0.875rem · caption 0.75rem (the smallest allowed size). Moment titles use the h2 or h3 size in serif.
- **Motion**: `--duration-fast` 150ms, `--duration-base` 220ms, easing `cubic-bezier(0.2, 0.7, 0.2, 1)`. A global `prefers-reduced-motion: reduce` rule sets durations to 0 and stops animations.
- **Focus ring**: 2px `--accent` ring with a 2px offset in `--background`, on every focusable element.
- **Touch targets**: minimum 44px. There is no small button size.

### Theme mechanics

The app runs with `cacheComponents: true` (see `next.config.ts`). Reading `cookies()` in the root layout would make the whole page wait for the request and fail the build unless wrapped in Suspense, which a root `<html>` tag cannot be. So the cookie is read in the browser, not on the server:

1. The cookie is `moments-theme`, value `light` or `dark`, path `/`, max age one year, `SameSite=Lax`, not `HttpOnly` (the inline script must read it).
2. The root layout puts a small blocking inline `<script>` in `<head>`. It reads the cookie and, only when the value is `light`, sets `data-theme="light"` on `<html>`. It also creates or updates its own `<meta name="theme-color">` tag (dark `#1a1410`, light `#faf6f0`), so it does not depend on Next's streamed viewport tags. Dark needs no theme change because it is the CSS default. `<html>` gets `suppressHydrationWarning` because the script changes it before React starts.
3. The `ThemeToggle` (client component) sets `data-theme`, the meta tag and the cookie at once, then calls the `setTheme` Server Action. The action is kept because Safari caps cookies written by `document.cookie` at 7 days, and only a server set cookie lasts the promised year. The action does not redirect or revalidate; setting a cookie already refreshes the page, which is harmless because `data-theme` is not a React prop.
4. `viewport` (static) sets `colorScheme: "dark light"` and `viewportFit: "cover"`, not `themeColor`. Because `cover` exposes all safe area insets, the top bar and page sides pad with `env(safe-area-inset-top/left/right)` too (landscape, installed app).

### Component kit (`src/components/ui`)

| Part | Notes |
|---|---|
| `Button`, `SubmitButton` | variants primary, quiet, ghost, danger; sizes: one (44px) plus an icon only 44px square. `SubmitButton` keeps the busy label and `useFormStatus` behavior from the old one. |
| `Field`, `TextArea`, `DateField` | label, hint, error wired with `aria-describedby`. `DateField` wraps the native date input with `color-scheme` so it follows the theme. Error shows a message and a danger border. |
| `PickerField` | a `fieldset` of checkbox rows (person circle plus display name) with a count of selected; native checkboxes, no custom combobox. Used for Companions. |
| `TextLink`, `Banner` | `Banner` tones: success, danger, info. It replaces `FormMessage`. `role="alert"` for danger, `role="status"` otherwise. Always an icon plus text. |
| `Wordmark` | the word Moments in the serif, with a small accent dot. No logo file. |
| `Avatar`, `AvatarStack` | sizes 28, 36, 48. See Value sourcing. `AvatarStack` shows up to four, then `+N`. |
| `Photo` | client component. `fit="card"` is a 4:3 box with `object-cover`; `fit="whole"` shows the full image with `object-contain`, max 80vh. `loading="lazy"`. On error it swaps to the placeholder gradient; on mount it also checks `img.complete && naturalWidth === 0`, because the image can fail before React hydrates and `onError` would never fire. A plain `img` is used because photos are signed R2 URLs. |
| `MomentCard` | described in AC-9. Whole card is one link (the title link stretches over the card). Hover lifts by 2px and adds `--glow`, only when motion is allowed. |
| `EmptyState`, `Skeleton`, `ProgressBar` | `ProgressBar` has `role="progressbar"` with value, a file name, a percent, and an error state with a message and a retry slot. |
| `Dialog` | native `<dialog>` with `showModal()`. Click outside closes it through a handler that checks the click landed on the dialog itself (padding sits on an inner wrapper); `closedby` is not relied on. While open, `:root:has(dialog[open]) { overflow: hidden }` stops the page scrolling behind on iOS. Phones: a sheet pinned to the bottom with `--radius-xl` top corners, `max-height: 90dvh`, bottom safe area padding, entry animation with `@starting-style` (the close animation may not play in Safari, accepted). Desktop: centered, max 28rem. A small dialog context allows one open dialog at a time. |
| `ToastProvider`, `useToast` | two live regions in the root layout, present before any toast: `role="status"` for polite toasts and `role="alert"` for errors. `show({ message, tone })`. Toasts sit outside an open modal dialog and so are hidden by it; inside a dialog, use a `Banner`. |

### App shell (`src/components/shell`)

- `AppShell` wraps signed in pages: top bar (wordmark, notifications link when it exists, Settings link) from 768px up; a bottom tab bar below that.
- Tab bar: sticky at the bottom of a flex column with minimum height `100dvh`, so it takes real space and needs no matching content padding (this stays correct at 200% text zoom). At least 56px tall plus `env(safe-area-inset-bottom)`, `--card` background with a top `--border`. Pin a Moment is the center tab, drawn as an accent filled circle.
- `PageContainer` with width `narrow`, `feed` or `wide`.
- `AuthShell` (public pages) keeps its job but uses `Wordmark`, `PageContainer width="narrow"`, and a compact `ThemeToggle` at the bottom.
- The nav list lives in one file, `src/components/shell/nav.ts`: `{ label, href, icon, enabled }`. Destinations for features not built yet (Pin, Lifeline, Circle) are `enabled: false` and do not show. `/styleguide` renders the full set with a preview flag.

## Feature design

**Data model sketch**: none. No database change. The only stored value is the `moments-theme` cookie.

**API surface** (no HTTP endpoints):
| Action | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `setTheme` (Server Action, `src/app/actions/theme.ts`) | POST via form | `theme`: `"light"` or `"dark"` (req, checked with Zod) | sets cookie, redirects back or revalidates | public | invalid value is ignored and the cookie is not changed |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Theme on first paint | `light` or `dark` | `moments-theme` cookie read in the browser; missing or invalid means dark (this spec) |
| `Avatar` | initials | up to two letters: first letter of the first two words of `displayName` (a person's display name from spec 0002), uppercased; one word gives one letter |
| `Avatar` | color | `--avatar-N` where N = (stable hash of the person's id mod 6) + 1; the id is the person's `_id` from spec 0002 |
| `MomentCard` | cover and `+N` | first Keepsake photo URL (signed R2 URL) from the caller; `+N` = photo count minus 1 |
| `MomentCard` | event date text | the Moment's event date, formatted with `timeZone: "UTC"` (an event date is a calendar date, so the viewer's time zone must not shift it a day; the existing `LocalDate` is for instants and is not used here) |
| `MomentCard` | placeholder gradient | `--avatar-N` to `--avatar-(N mod 6 + 1)` at 135 degrees, so 6 wraps to 1; N from a stable hash of the Moment id mod 6, plus 1 |
| `MomentCard` | story excerpt | the Moment's story text, cut to two lines with CSS `line-clamp` (no stored excerpt) |
| `Photo` | width/height | not known; the 4:3 box or max 80vh frame reserves the space, so no layout jump |
| Tab bar | active tab | the current path from `usePathname()`; match is exact for `/`, prefix for the others |
| Toast | message, tone | the caller of `useToast().show` |

**Key invariants**:
- Components never contain a hex color; they use token classes only.
- Every interactive element has a visible focus ring and a 44px target.
- Meaning is never carried by color alone (banners and errors always have an icon and words).
- Kit parts are plain React with Tailwind classes. Only parts that need the browser (`Dialog`, `ToastProvider`, `ThemeToggle`, `Photo`, `SubmitButton`, `PickerField`) are client components.

**Security model**: no new data and no permissions. `/styleguide` calls `verifySession` (spec 0003) and sets `robots: noindex`. The theme cookie holds no personal data.

**Configuration required**: none. Fraunces loads through `next/font/google` like Geist already does.

**Edge cases**:
- Long display names and titles truncate with an ellipsis or clamp; they never push layout wider.
- A person with no letters in their name (for example only symbols) shows `?`.
- A broken photo URL or a signed URL that has expired shows the gradient placeholder, not a broken image icon.
- Cookies blocked: the toggle still works for the current page; the choice is not remembered.
- Dialog opened while another is open: the kit supports one dialog at a time; a second `showModal` closes the first.
- Text zoom 200%: tab bar labels wrap to two lines at most and the bar grows.
- Old browsers without `<dialog>`: not supported (iOS 15.4 and later, current desktop browsers, which fits the family's devices).

**Critical test scenarios**:
- Contrast: parse the token values for both themes and assert every listed pair meets AC-2, verifies **AC-2**.
- Theme script: with no cookie the page has no `data-theme`; with `moments-theme=light` the script sets it; with `moments-theme=purple` it does not, verifies **AC-3**, **AC-4**.
- `setTheme` rejects a value that is not `light` or `dark` and leaves the cookie unchanged, verifies **AC-4**.
- Avatar: same id gives same color in both renders; `"Maya Rao"` gives `MR`; `"Maya"` gives `M`, verifies **AC-11**.
- `MomentCard`: no photo shows the gradient; five photos show `+4`; a story shows an excerpt; no place shows no place line, verifies **AC-9**.
- Dialog: opening moves focus in, Escape closes it, focus returns to the opener, verifies **AC-13**.
- Toast: error tone uses `role="alert"`; the fourth toast pushes out the oldest, verifies **AC-13**.
- Existing sign in tests keep passing after the migration, verifies **AC-15**.
- Visual check at 360, 768 and 1280 in both themes through `/styleguide`, verifies **AC-7**, **AC-16**, **AC-17**.

## Build plan

Approach is Skateboard: first a thin whole that every current screen runs on, then grow the kit for the features that come next.

1. Tokens and theme: rewrite `globals.css` (tokens, both themes, color-scheme, motion rules), add Fraunces and the serif font token in `layout.tsx`, the inline theme script, the `viewport` export, `setTheme` action and `ThemeToggle`; satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-14**.
2. Contrast test: a Vitest test that reads the token block and checks the pairs listed under Tokens; also add the DOM test tooling (happy-dom, Testing Library, `*.test.tsx`); satisfies **AC-2**.
3. Core kit: `Button`, `SubmitButton`, `Field`, `TextLink`, `Banner`, `Wordmark`, with all states; satisfies **AC-6** (for these parts), **AC-5**.
4. Shell: `AppShell`, tab bar, top bar, `PageContainer`, `nav.ts`, and the `AuthShell` update; satisfies **AC-7**, **AC-8**.
5. Migrate every current screen (sign in, sign up, forgot password, reset, verify email, Settings, Hearth stub) onto the kit, delete `auth/ui.tsx` and the placeholder token comment, run existing tests; satisfies **AC-15**.
6. Form extras: `TextArea`, `DateField`, `PickerField`; satisfies **AC-6**.
7. People and photos: `Avatar`, `AvatarStack`, `Photo`, `MomentCard` with the placeholder gradient; satisfies **AC-9**, **AC-10**, **AC-11**.
8. Feedback parts: `EmptyState`, `Skeleton`, `ProgressBar`; satisfies **AC-12**.
9. Overlays: `Dialog` with sheet behavior, `ToastProvider` and `useToast`; satisfies **AC-13**.
10. `/styleguide` page showing everything in both themes; satisfies **AC-16**.
11. Component tests for the scenarios above and a walk through the styleguide at 360, 768 and 1280 wide in both themes; satisfies **AC-7**, **AC-9**, **AC-11**, **AC-13**, **AC-17**.

## Consequences

**Positive**:
- Pin a Moment and the Hearth start with every part they need, so they spend time on behavior, not looks.
- One source of colors and an automated contrast check keep both themes readable as the app grows.
- No new runtime packages, so nothing extra to keep updated.
- The page can still be prepared ahead of time by Next because the theme is not read on the server.

**Negative / tradeoffs**:
- A small kit written by hand means we own its accessibility. The native `<dialog>` and native inputs cover most of it, but the toast and picker are ours to keep correct.
- The inline theme script is a second place that knows the cookie name and values. Keep it next to the cookie constants and cover it with the test above.
- The cross check confirmed every token pair passes AC-2 as computed, with thin margins at light accent on background (4.63:1), dark border-strong on raised (3.05:1) and dark avatar-2 text (4.90:1).
- Serif headings add one font download (variable font, a modest size).
- A visitor with JavaScript off always sees dark, and the toggle does nothing for them.

**Neutral**:
- Video, avatars with photos, and the app icon are not part of this feature (Install on your phone owns the icon).
- Components must use token classes; any new color goes through `globals.css` and the contrast test.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Follow-up

- [ ] Verify at build time that the inline script approach passes `next build` with `cacheComponents: true`, and that no flash appears on a cold load in Safari on iPhone.
- [ ] When Pin a Moment is designed, confirm `DateField` supports a Moment dated by year only (the scope allows it), or add a year only mode.
- [ ] Installing the `shadcn` or Radix route later is possible, but it was declined here; revisit only if overlays grow beyond one dialog and a toast.
- [ ] Install on your phone should set the app icon, splash and `apple-mobile-web-app-status-bar-style` using these tokens.
- [ ] `tailwind-css-patterns` conventions are not yet referenced in root `AGENTS.md` `## Rules`; they apply to every file in the project and belong at root level.
- [ ] Add a root `AGENTS.md` pointer to this spec's token rule ("no hex colors in components") once built.
