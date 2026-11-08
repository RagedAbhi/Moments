# 0004. Rationale: a cozy dark room design system

## Context

Moments is a private album for a family and a few friends, used on laptops and as an installable app on iPhone. The scope asks for a warm, simple style that feels like a family album, not a social feed, and that reads well on a phone and a wide screen. Sign in was built first with placeholder tokens in `globals.css` and three small parts in `src/components/auth/ui.tsx` and `shell.tsx`. Pin a Moment, the Hearth, Echoes and Lifeline all need shared parts, so deciding the look once now is cheaper than each feature inventing its own.

Forces that shaped the choice:
- One person builds this in a day, on Next.js 16 with Tailwind 4 and `cacheComponents: true`.
- The audience includes older relatives, so legibility and big tap targets matter more than flair.
- Photos are the content; the interface should step back.
- iPhone is a first class device, so thumb reach and the safe area matter.
- Dark and light must both stay readable as the app grows.

## Options considered

### Option 1: Hand built kit on Tailwind tokens, themed with a cookie

CSS tokens in `globals.css`, a small React kit written for this app, native browser elements where possible (`<dialog>`, date input, checkboxes), and a cookie that remembers the theme.

**Pros**:
- No new packages; builds on Tailwind 4 and the existing sign in parts.
- Native elements bring focus handling and mobile behavior for free.
- Fits a one day build, and every part exists because a planned feature needs it.

**Cons**:
- We maintain accessibility for the parts we write (toast, picker).
- More code than pulling ready made components.

### Option 2: shadcn/ui with Radix primitives

Generate components from the shadcn registry, themed with the same tokens.

**Pros**:
- Strong accessibility and animation for dialogs, menus and toasts.
- Large pool of examples.

**Cons**:
- Adds a config file, several packages and generated code to own and restyle.
- Most of its parts (menus, tabs, command palette) are not needed yet.
- The default look needs real restyling to feel like an album.

### Option 3: A component library such as Mantine or Chakra

**Pros**:
- Everything exists on day one.

**Cons**:
- Heavy for a tiny app, and a strong house style that fights the album mood.
- A second styling system next to Tailwind.

### Option 4: Leave styles per feature

**Pros**:
- Nothing to do now.

**Cons**:
- Every feature invents its own look; sign in already shows the drift. Fixing it later touches every screen.

## Rationale

Option 1 wins because the app is small, the parts list is short and known, and the browser already does the hard accessibility work for the biggest risks (the dialog and form controls). The two parts we write ourselves, the toast and the picker, are simple and covered by tests. shadcn was the runner up; its cost is setup and restyling for parts we do not need, and the engineer chose the native dialog.

The mood came from the engineer: cozy dark room, built from the existing warm palette. Dark is the default, so the light theme is the exception and gets a toggle. The engineer chose "a cookie read on the server" so the right theme is painted on first load. That choice cannot be followed literally here: `next.config.ts` turns on `cacheComponents`, and reading `cookies()` in the root layout makes the page request time work that must sit inside a Suspense boundary, which `<html>` cannot be. The same goal (no flash, one year memory, works across the site) is met by keeping the cookie but reading it with a tiny inline script before first paint, and by making dark the CSS default so dark visitors need no script at all. The runner up was local storage; it was dropped because the cookie also works for a form post with JavaScript off and can be set by a Server Action.

The contrast numbers in the token table are the kind of value that quietly drifts. An automated test over the token file turns the engineer's AA target into something that fails a build, so it keeps holding as colors change. A single 44px button size follows from the same accessibility target; a small size would break it.

Fraunces for headings and Geist for the rest gives the album character without hurting form readability. Cards show one cover photo cropped to 4:3 so the Hearth rows stay even, and the Moment shows the whole uncropped photo so no one's face is cut off. The card shows a story excerpt, which makes cards taller; that was a deliberate choice by the engineer for a warmer feel.

The existing screens move onto the kit now (rather than later) so there is never a period with two looks, and the old placeholder code can be deleted.
