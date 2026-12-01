# UI kit

## Overview

The shared building blocks for every screen: buttons, fields, cards, dialog, toast, avatars and more. It follows spec 0004. The signed in frame (top bar, phone tab bar) lives next door in `src/components/shell`. See every part at `/styleguide`.

## Conventions

- Colors, type and spacing come from the tokens in `src/app/globals.css` (Tailwind 4 classes such as `bg-card`, `text-muted`, `border-border`). Do not hard code colors. `src/app/tokens.test.ts` checks contrast, so a token change can fail it.
- Join class names with `cn` from `src/lib/cn.ts`. Use literal class names so Tailwind can see them.
- Touch targets are at least 44px (`min-h-11`). Meaning never rests on color alone: banners and field errors carry an icon and words.
- Errors and notices use `Banner` (danger is `role="alert"`, the rest `role="status"`). `Toast` is for short outcomes and is hidden behind an open `Dialog`, so show failures inside the dialog with a `Banner`.
- `Dialog` is a native `<dialog>` and returns focus to what opened it. Only one is open at a time.
- `OneTimeLink` shows a link once (read only box, Copy, and Share where the browser has it). Invite links use it.
- On phones, a screen can hide the top bar and tab bar by rendering `HideChrome` (`src/components/shell/hide-chrome.tsx`); New Moment and the Moment page do. The top bar's page title and back arrow come from `PAGES` in `src/components/shell/top-bar-title.tsx`.
- `KeyboardInset` (mounted once in the root layout) sets `--kb-inset`, the on screen keyboard height. Bottom sheets pad by it and sticky bottom bars sit that far above the bottom, so the keyboard never covers a field.
- Hearth and Circle are one `TabPager` (`src/components/shell/tab-pager.tsx`): both render on `/` and `/circle` through `src/app/(app)/_tabs/`, and the pure drag and landing rules are in `src/lib/pager.ts`. The tab bar and the top bar title read the page on screen from `tab-store.ts`. Keep gesture listeners passive, and do not call `usePathname` in anything that wraps dynamic routes unless it sits inside Suspense.
- The phone tab bar has five places, set in `NAV` in `src/components/shell/nav.ts`: Home (`/`), Journal, New Moment, Circle and You. New Moment and Search open as sheets over the page you were on: intercepted routes in the `@modal` slot under `src/app/@modal/` (the root layout renders the slot, so its catch all does not claim pages outside `(app)`), drawn by `Sheet` (`src/components/shell/sheet.tsx`). The same pages still work as full pages when opened directly. Search reads `/api/search`, with its own rate limit (`searchKey`).
- Every signed in page change animates through `PageMotion` (`src/components/shell/page-motion.tsx`), mounted once in `src/app/(app)/template.tsx`. The direction (`nav-forward`, `nav-back`, `tab`, `sheet-up`, `sheet-down`) is a view transition type, and each maps to a CSS class of the same name in `globals.css`.
- Show a person with `Avatar` (color comes from a hash of their id). Dates that depend on the viewer use `LocalDate` from `src/components/auth`.

## Tests

- Component tests opt in to the DOM with `// @vitest-environment happy-dom` on the first line. `src/test/dom-setup.ts` cleans up after each test.
- happy-dom may lack `<dialog>` methods. Copy the small `showModal` and `close` stand in from `dialog.test.tsx`.

## Related specs

- [0004 Look and feel](../../../docs/specs/0004-look-and-feel/index.md)

_Drafted by /sync from the introducing change, worth a quick human pass._
