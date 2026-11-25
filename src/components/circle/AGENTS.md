# Circle screens

## Overview

The client parts of the `/circle` page and the signed in invite landing: friend requests, Your Circle, Add a friend, and invite links. The page is `src/app/(app)/circle/page.tsx`, the Server Actions are `src/app/actions/circle.ts`, and the rules are in `src/lib/data` (`friends.ts`, `invites.ts`). Follows spec 0005.

## Conventions

- Every form posts to a Circle action through `useCircleAction` (`use-circle-action.ts`). It toasts the result, refreshes the page when the action says `stale`, and lets the caller react with `onResult`.
- Actions return the shared `FormState` (`src/lib/form-state.ts`). Circle adds `person`, `status`, `expiresAt` and `stale` to it.
- The viewer always comes from `verifySession()` in the action. A posted person id is only a target the data layer checks.
- Every mutation calls `revalidatePath("/", "layout")`, because the nav badge is read in the `(app)` layout.
- The nav badge: `src/lib/nav-badges.ts` returns a promise of counts by href. The layout passes it, not awaited, to `AppShell`, and `NavLinks` resolves it inside a Suspense boundary. To turn a nav item on, set `enabled: true` in `src/components/shell/nav.ts`. It carries two counts: `/circle` (requests) and `/notifications` (unread, spec 0011); the hrefs that show a badge are `BADGED_HREFS` in `nav.ts`.
- A new invite link lives only in the state of `CreateInvite`. Never put it in the URL, a cookie or server props. No list shows a token or link.
- Invite by email (spec 0020): `InviteByEmail` and `ResendInvite` in `invite-by-email.tsx` post to `sendInviteEmailAction`, `addFriendByEmailAction` and `resendInviteEmailAction`. It is used in Settings, in Circle search and in the Search sheet, and it stays under a search that found someone, because the match may not be who was meant. When the address already has an account the form offers Add as friend and never names the person. `PersonResultRow` (in `circle-search.tsx`) is the one result row for people, also used by the Search sheet.
- One wording for "no such username" (`MESSAGES.lookupNotFound`), whether the name is missing or invalid.
- Signed in people reach `/sign-up?invite=...` through the rule in `src/lib/proxy-rules.ts`.

## Tests

- Rules and limits: `src/app/actions/circle.test.ts` and `src/lib/data/circle-screens.test.ts` (in memory MongoDB, session swapped out).
- Screens: `circle.test.tsx` here. It replaces the Server Actions with mocks.

## Related specs

- [0005 Friends and invites screens](../../../docs/specs/0005-friends-invites/index.md)
- [0020 Invite by email](../../../docs/specs/0020-invite-by-email/index.md)

_Drafted by /sync from the introducing change, worth a quick human pass._
