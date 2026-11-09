# 0008. Install Moments on your phone and desktop

**Date**: 2026-11-09
**Status**: In Progress

## Summary

Moments becomes installable. On an iPhone you add it to the home screen and it opens full screen with its own icon and the name Moments. On Chrome and Edge a real Install button appears, and the app opens in its own window. We do this with a web manifest (a small file that tells the phone the app's name, icon and colors) and no service worker (a background script for offline use), as spec 0001 decided. Two small hints in the app teach people how to install, because iPhone Safari has no install button of its own.

## Context

Moments is used mostly on phones by family and close friends. A website in a browser tab shows browser bars, forgets where you were, and is easy to lose. Spec 0001 decided the app is installable through a manifest and iOS meta tags, with no native wrapper and no service worker, and left the icon sizes, safe areas and install help for this feature.

Facts that shape the design:
- iPhone gives no install prompt. The only way is Share, then Add to Home Screen, which most people never find on their own.
- The installed iPhone app keeps its own cookies, apart from Safari. Someone signed in in Safari signs in once more in the installed app. The session already lasts 400 days, so this happens once.
- Links in emails (verify email, reset password, invites) always open in the browser, never in the installed app.
- With the status bar set to draw behind the app, iOS paints the clock and battery in white. On the light theme that is unreadable unless something dark sits behind it.
- The route guard (`src/proxy.ts`) already leaves the manifest and icons open to signed out visitors. Without that, the iPhone would get no name or icon at install time.
- There is no logo file. The Wordmark is the word Moments in the serif with a small accent dot.

## Requirements

**User stories**:
- As a person, I want to add Moments to my home screen, so that it opens like a real app and I can reach it in one tap.
- As an iPhone user, I want clear steps for installing, so that I do not have to know where Safari hides the option.
- As a desktop user on Chrome or Edge, I want an Install button, so that Moments gets its own window.
- As an installed user, I want nothing hidden under the clock or the home bar, so that every screen is usable.

**Acceptance criteria** (the contract, each independently checkable):
- **AC-1**: `/manifest.webmanifest` answers 200 to a signed out visitor with no redirect. It has `name` "Moments", `short_name` "Moments", a one line `description`, `id` "/", `start_url` "/", `scope` "/", `display` "standalone", `background_color` and `theme_color` both `#1a1410`, no `orientation` lock, icons of 192 and 512 pixels (purpose `any`) plus a 512 pixel maskable icon, and one shortcut "New Moment" that opens `/new`.
- **AC-2**: The icon is a serif M (outlined once from Fraunces and saved as SVG paths) filled `#f3ebe1`, with the small accent dot (`#e08a5f`) at its baseline right, on `#1a1410`. The `any` icons and the apple icon are square, fully opaque (iOS fills clear areas with black and rounds the corners itself) with the art centered in the middle 70 percent. These files are served to a signed out visitor with no redirect: an SVG icon, a 180 pixel `apple-touch-icon`, the 192 and 512 pixel icons, the 512 pixel maskable icon (artwork kept inside the central 80 percent so round and rounded masks do not cut it), and a `favicon.ico` that replaces the default Next.js one.
- **AC-3**: Every page carries the iOS tags: web app capable, app title "Moments", status bar style `black-translucent`, and the `apple-touch-icon` link. Added to the iPhone home screen, the app shows the Moments icon and name, and opens full screen with no Safari bars.
- **AC-4**: When running as an installed app (display mode `standalone`), nothing sits under the status bar, the notch or the home bar at any width. A fixed strip as tall as the top safe area, painted `#1a1410` in both themes, sits at the top so the white clock is readable on the light theme, and page content starts below it. Modal dialogs, which draw above the strip, also pad their top by the safe area. Outside the installed app (a normal browser tab) nothing changes.
- **AC-5**: Settings has an "Install Moments" card. It reads the situation after the page loads in the browser and shows one of these, in words:
  - iPhone or iPad in Safari or Chrome, not yet installed: three numbered steps ("Tap the Share button", "Scroll down and tap Add to Home Screen", "Tap Add") and the line "The installed app signs in on its own, so you sign in once more there."
  - iPhone or iPad inside another app's browser (Instagram, Gmail and similar, found by their user agent markers): "Open Moments in Safari to install it."
  - A browser that offers an install prompt (Chrome, Edge): an "Install Moments" button that opens the browser's own prompt. The app counts as installed when the browser fires `appinstalled` or the prompt's `userChoice.outcome` is "accepted"; the card then says Moments is installed.
  - Any other browser, or a browser whose prompt was declined (the stored prompt is used up): one line saying to use the browser's menu to install or add to the home screen.
  - Already running as the installed app: "Moments is installed on this device." and no steps.
- **AC-6**: The Hearth shows a dismissible banner "Add Moments to your home screen" only when all of these hold: not running as the installed app, the device is an iPhone or iPad or the browser offers an install prompt, and it was not dismissed before. It has a "How to install" action (on a browser with a prompt it is an "Install" button that opens the prompt; elsewhere it goes to the Settings card) and a "Not now" button. "Not now" hides it for good on that device. It is never part of the server render, so it never flashes and never shows in the installed app. If the browser's storage is blocked it stays hidden.
- **AC-7**: On Chrome or Edge on desktop, the Install button (AC-5) opens the prompt, and after installing, the app opens in its own window at `/` with the title bar colored `#1a1410` on both themes (the theme script sets the `theme-color` tag to `#1a1410` whenever the page runs as the installed app).
- **AC-8**: The installed app opens at `/`. A signed out person lands on the sign in page and, once signed in, stays signed in (the existing 400 day session). The manifest and every icon stay reachable while signed out (the proxy matcher is locked by a test).
- **AC-9**: No service worker is registered. Opening the installed app with no network shows the browser's own offline page. No page behaves differently from today in a normal tab.
- **AC-10**: The Settings card and the Hearth banner work at 360, 768 and 1280 pixels wide, every control is at least 44 pixels tall, they work with a keyboard, and their text (not color) says what is going on.

## Options considered

### Option 1: Manifest, icons, safe areas and two install hints, no service worker

Do what spec 0001 decided and add the three missing pieces: icons, safe area handling, and install help in the app.

**Pros**:
- Smallest thing that is truly installable on every target.
- No service worker means no stale cache bugs and nothing to version.
- Helps iPhone users, who get no browser help.

**Cons**:
- No offline page.
- The hint cannot know if the app is already installed while the person is still in Safari, so the banner can show again after install until dismissed.

### Option 2: Option 1 plus a service worker with a friendly offline page

Adds a tiny service worker that serves one "You are offline" page when there is no network.

**Pros**:
- A kinder message than the browser's own error.

**Cons**:
- A service worker is a second moving part with its own update and cache rules, for a page the app can barely use anyway.
- Moments needs the server for everything it shows.

### Option 3: Manifest and icons only, no in app hints

**Pros**:
- Least code.

**Cons**:
- On iPhone nobody finds the install step. The feature would exist but go unused.

## Decision

**Chosen option**: Option 1: Manifest, icons, safe areas and two install hints, no service worker

Add `src/app/manifest.ts`, generated icons, the iOS metadata, safe area handling for the installed app, and an install provider that feeds a Settings card and a Hearth banner.

**Implementation skills**: `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`)

## Rationale

Spec 0001 already chose a manifest with no service worker, and the forces have not changed: a small trusted group, one day of build time, and an app that needs the server for everything. The only real problem left is discovery on iPhone, so the hints carry the value of this feature. A service worker for an offline page would cost more to keep right than it gives. The translucent status bar was chosen for a fuller look, so the dark strip in AC-4 makes it safe on the light theme.

## Feature design

**Data model sketch**: none. No new collection, field or index.

**Files and routes**

| Item | Where | Notes |
|---|---|---|
| Manifest | `src/app/manifest.ts` (served at `/manifest.webmanifest`) | Built from `src/lib/app-info.ts`. |
| App info constants | `src/lib/app-info.ts` | `APP_NAME` "Moments", `APP_DESCRIPTION` "Every moment has a story. Every story has people." (the root `metadata.description` then reads it from here), and the colors from `THEME_COLORS.dark` in `src/lib/theme.ts` so there is one source. |
| Icon source | `src/app/icon.svg` | The M with the dot, as paths (no font needed at render time). |
| Apple icon | `src/app/apple-icon.png` (180, opaque) | Next adds the `apple-touch-icon` link on its own. |
| Manifest icons | `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | Committed files. The maskable one fills the whole square with `#1a1410` and keeps the art in the middle 80 percent. |
| Favicon | `src/app/favicon.ico` (16, 32, 48) | Replaces the default one. |
| Icon script | `scripts/make-icons.ts`, `pnpm icons:build` | Renders the PNGs from the SVG with `sharp` and the `.ico` with `png-to-ico` (both dev dependencies, since `sharp` cannot write `.ico`). Run once, then the files are committed. |
| iOS metadata | `src/app/layout.tsx` (`metadata.appleWebApp`) | `{ capable: true, title: "Moments", statusBarStyle: "black-translucent" }`. |
| Install provider | `src/components/install/install-provider.tsx` (client) | Mounted in the root layout `src/app/layout.tsx`, not the signed in layout, because `beforeinstallprompt` often fires on the sign in page and a client side move to `/` would otherwise lose it. Holds `{ ready, standalone, platform, canPrompt, prompt(), installed }`. |
| Settings card | `src/components/install/install-card.tsx` | Used in `src/app/(app)/settings/page.tsx`, with the anchor `#install`. |
| Hearth banner | `src/components/install/install-banner.tsx` | Used in `src/app/(app)/page.tsx`, built on the existing `Banner`. |
| Safe area strip | `src/app/globals.css` | Inside `@media (display-mode: standalone)`. |
| Theme script | `src/lib/theme.ts` (`themeScript`) | When `display-mode: standalone` matches, set the `theme-color` meta tag to `THEME_COLORS.dark` whatever the saved theme. |
| Dialog padding | `src/components/ui/dialog.tsx` | In standalone, add the top safe area to the dialog's top padding. |

**Detection rules** (all run in the browser after mount, never during the server render):
- Installed app: `window.matchMedia("(display-mode: standalone)").matches` or `navigator.standalone === true`.
- iPhone or iPad: user agent contains `iPhone` or `iPad`, or `navigator.platform === "MacIntel"` with `navigator.maxTouchPoints > 1` (iPadOS reports as a Mac). Chrome on iOS (`CriOS`) counts as iPhone and gets the same steps. In app browsers (user agent contains `FBAN`, `FBAV`, `Instagram`, `Line/`, `GSA/`, `Gmail` or `Twitter`) get the "Open Moments in Safari" line.
- Install prompt: the `beforeinstallprompt` event is captured once in the provider (it can fire before a screen mounts), its default is prevented, and the event is stored. `prompt()` calls `event.prompt()`, clears the stored event whatever the answer, and sets `installed` when `userChoice.outcome` is "accepted". The `appinstalled` event also sets `installed`.
- Dismissed: `localStorage["moments-install-dismissed"] === "1"`, read and written inside try and catch.

**Safe area strip (AC-4)**: inside `@media (display-mode: standalone)`, a fixed `body::before` of height `env(safe-area-inset-top)`, background `#1a1410`, high z index, no pointer events. The signed in layout and `AuthShell` keep their own top padding; on phones (below 768 pixels) the `<main>` in `app-shell.tsx` adds the safe area to its existing vertical padding in standalone (`calc(1.5rem + env(safe-area-inset-top))`, not a replacement). From 768 pixels the header already pads for the safe area. Bottom and side safe areas are already handled in `app-shell.tsx` and `page-container.tsx`.

**Value sourcing**

| Action | Value produced / displayed | Source |
|---|---|---|
| Manifest | name, short name, description | `APP_NAME` and `APP_DESCRIPTION` in `src/lib/app-info.ts` (decided here) |
| Manifest | `theme_color`, `background_color` | `THEME_COLORS.dark` in `src/lib/theme.ts` (spec 0004) |
| Manifest | icon paths and sizes | files in `public/icons/` produced by `pnpm icons:build` |
| Manifest | shortcut target | the route `/new` (spec 0006) |
| Settings card | which of the four states to show | provider: `standalone`, `platform`, `canPrompt`, `installed` (browser APIs above) |
| Hearth banner | show or hide | provider values plus `localStorage["moments-install-dismissed"]` |
| Safe area strip | height | CSS `env(safe-area-inset-top)` |
| Status bar text color | white | fixed by iOS for `black-translucent`; the strip color `#1a1410` is `THEME_COLORS.dark` |

**Key invariants**:
- No code on the server decides if the app is installed or which device it is; only the browser does.
- The banner and the card never render during the server render, so the first paint has no install UI and nothing jumps.
- The manifest and every icon path stay outside the sign in gate.
- Nothing registers a service worker.

**Security model**: no data and no new endpoints beyond static files. The manifest and icons are public by design and contain no personal data. The dismissed flag is a per device browser setting, not account data.

**Configuration required**: none. No new environment variables. Two dev dependencies, `sharp` and `png-to-ico`, for the icon script only.

**Critical test scenarios**
- Happy path: a unit test calls `manifest()` and checks every field in AC-1 and that each listed icon file exists in `public/icons/`, verifies **AC-1**, **AC-2**.
- Happy path: the proxy matcher test checks the regex against `/manifest.webmanifest`, `/icon.svg`, `/apple-icon.png`, `/favicon.ico` and `/icons/icon-192.png` (all unguarded) and against `/` and `/new` (guarded), and notes that the `icon` prefix also leaves any future `/icon…` route open, verifies **AC-8**.
- Theme script: with standalone matching, the `theme-color` tag is `#1a1410` on the light theme too, verifies **AC-7**.
- Card states: iPhone user agent shows the steps; a fake `beforeinstallprompt` shows the Install button and calls `prompt`; `standalone` shows "installed"; an unknown browser shows the one line, verifies **AC-5**.
- Banner: shows only when allowed; "Not now" stores the flag and hides it; blocked storage hides it; never shows in standalone, verifies **AC-6**.
- No server markup: the server render of Settings and the Hearth contains neither the card steps nor the banner, verifies **AC-5**, **AC-6**.
- Manual on a real iPhone: add to home screen, check icon, name, full screen, clock readable on both themes, no content under the notch or home bar, verifies **AC-3**, **AC-4**.
- Manual on desktop Chrome: install, own window, title bar color, New Moment shortcut, verifies **AC-7**.

## Build plan

Approach: **Skateboard** (project default). Slice 1 is already a usable whole: once the manifest, icons and tags exist the app is installable. Hints and polish follow.

1. [x] Add `src/lib/app-info.ts`, `src/app/manifest.ts`, the icon SVG, `scripts/make-icons.ts` with `pnpm icons:build`, the generated PNGs and favicon, and `metadata.appleWebApp`; extend the proxy matcher test to cover the manifest and icon paths, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-8**
2. [x] Safe area strip, phone top padding on `<main>`, dialog top padding, and the standalone `theme-color` in the theme script, satisfies **AC-4**, **AC-7**
3. [x] Install provider in the root layout (detection, `beforeinstallprompt`, `appinstalled`) and the Settings "Install Moments" card with its states, satisfies **AC-5**, **AC-7**, **AC-10**
4. [x] Hearth banner with "Not now" and storage safe dismissal, satisfies **AC-6**, **AC-10**
5. [ ] Tests for the manifest route, the card states, the banner rules and no server markup; confirm nothing registers a service worker; then the manual checks on a real iPhone and desktop Chrome at 360, 768 and 1280 wide, satisfies **AC-9** and the rest

## Consequences

**Positive**:
- Moments opens like a real app on iPhone and desktop with one tap.
- iPhone users are told how to install, which is the step most people miss.
- No server, database or storage change, so the risk to existing features is small.

**Negative / tradeoffs**:
- The installed iPhone app keeps its own cookies, so everyone signs in once more after installing.
- Links in emails (verify email, reset password, invites) open in the browser, not the installed app. The person finishes there, or signs in again in the app.
- No offline support; without a network the browser's own page shows.
- The banner may still show in Safari after someone has installed, until they press "Not now". The browser cannot tell Safari that the app exists.
- On the light theme the installed app has a dark band behind the clock. This is the price of the translucent status bar.
- Safari on iOS has no install prompt event, so the iPhone path stays a set of written steps that can drift when Apple moves the Share menu.

**Neutral**:
- `sharp` and `png-to-ico` become dev dependencies, and the icon PNGs are committed files, not built at deploy time.
- The word Pin no longer appears anywhere; the manifest shortcut says New Moment.

## Follow-up

- [ ] Test on a real iPhone after deploy (add to home screen, signed out start, status bar on both themes), since a local server cannot be installed from a phone.
- [ ] Vercel needs the app served over HTTPS for install to work; the production domain does this, but a local `pnpm dev` address on a phone may not be installable.
- [ ] Later, when Notifications (feature 11) is designed, decide whether web push needs a service worker. That is a separate decision and this spec does not block it.
- [ ] The `pwa-development` skill named in spec 0001 is not installed; no action needed for this spec.
