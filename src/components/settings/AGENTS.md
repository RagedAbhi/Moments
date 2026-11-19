# Settings screens

## Overview

The client parts of the Settings sub pages and Edit profile. The pages are in `src/app/(app)/settings/` (`appearance`, `devices`, `email`, `install`, `invite`, `password`, `profile`), the list is `settings/page.tsx`, and the name rule is `updateDisplayName` in `src/app/actions/profile.ts`. Follows spec 0018 (AC-17 to AC-19).

## Conventions

- Every sub page wraps its content in `SubPage` (`sub-page.tsx`): the title is the one `h1` (screen readers only) and an optional intro line. The visible title and the back arrow come from the top bar, so a new sub page also needs an entry in `PAGES` in `src/components/shell/top-bar-title.tsx`.
- Each page calls `verifySession()` and renders inside `Suspense`, like the other `(app)` pages.
- `appearance.tsx` holds the three theme choices and the two clickable preview cards. Both go through `applyTheme` from `src/components/ui/theme-toggle.tsx`, so the ink reveal and the saved preference behave the same as the top bar switch.
- `EditProfileForm` posts to `updateDisplayName` and toasts the result. The data function is in `src/lib/data/users.ts` and the rate cap is in `THROTTLE`.

## Tests

- `appearance.test.tsx` here (component tests opt in to the DOM with `// @vitest-environment happy-dom`).

## Related specs

- [0018 Redesign the phone UI from the Figma](../../../docs/specs/0018-redesign-phone-ui-from-figma/index.md)

_Drafted by /sync from the introducing change, worth a quick human pass._
