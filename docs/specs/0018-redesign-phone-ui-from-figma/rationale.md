# 0018. Rationale: redesign the phone UI from the Figma

## Context

Moments has had three look and shape passes: spec 0004 (violet and Fraunces), spec 0012 (a quieter system and a top bar) and spec 0016 (a three place nav, a profile and a flat look). Features 18 and 20 were left open for the phone and for Settings. You then made a full Figma for the phone: light and dark screens, a UI kit and a collection image.

The Figma is not a plain restyle of the app. It shows a different front door (a welcome page), a short Settings list with sub pages, an Edit profile screen, and many things the app cannot do (Saved, Drafts, Bio, photo avatars, privacy toggles, blocked people, social sign in, notification filters). It also shows two bottom bars and two slightly different palettes.

The colors and fonts are shared by every screen, so a phone only look would need a second set of tokens. The page backgrounds were first kept by choice, then changed to the Figma's warm values, then to plain grays so the accent is the only color (2026-11-18). On 2026-11-19 the accent became a darker sunset orange and the welcome page became a sunset gradient in the style of an onboarding image the engineer supplied. The accent was chosen from matched light and dark pairs that all pass the 4.5 to 1 text rule on the backgrounds.

## Options considered

### Option 1: Tokens and fonts once, then rebuild phone screens in slices (chosen)

Change the accent and font tokens in one place, add the few new pages and the device theme choice, and restyle each screen group over them. Leave out Figma items the app cannot do.

**Pros**:
- One change in `globals.css` carries the new look to every screen, desktop included.
- Each slice leaves a working app and can be reverted alone.
- No new data model, so no migration of live data.

**Cons**:
- The walk at eight widths is large because many screens change.
- Some Figma screens have no matching screen, which you have to accept.

### Option 2: Phone only look with a second token set

Keep violet and Fraunces on desktop and add terracotta tokens for phone widths only.

**Pros**:
- Desktop is untouched.

**Cons**:
- Doubles the tokens and the contrast checks, and the two looks drift apart.
- Installed phone apps and desktop would look like different products.

### Option 3: Build every Figma screen, including the extras

Add Saved, Drafts, Bio, photo avatars, privacy toggles, blocked people and social sign in so each Figma screen exists.

**Pros**:
- Matches the Figma exactly.

**Cons**:
- Each extra changes rules and data (who can request or tag you, where photos load, account linking), so it is several features hidden in one redesign.
- It would turn a look and usability pass into new product behaviour with new risk.

## Rationale

Option 1 fits the forces in the context: the tokens are shared, so doing them once is cheaper and safer than doubling them (Option 2), and the app's rule for Release 3 is the same product, same data, same sign in. Option 3 breaks that rule, so each extra can become its own feature when you want it.

You made the main calls: the bottom bar stays as built, the new look applies everywhere with layouts unchanged, Lora and Inter, light, dark and device theme, a welcome page with a gradient instead of a photo, a list style Settings with sub pages, display name only in Edit profile, Circle stays as in feature 25, Copy only for invites, Figma wording with the app's own nouns, and terracotta on the existing backgrounds (later changed: plain gray backgrounds and a sunset orange accent).

I decided these myself: the welcome page only for the bare address (so a link in an email never adds a tap), the rate limit of 10 name changes an hour, the soft tint values (picked so accent text on the tint passes 4.5 to 1), no Open email app button (a web page cannot reliably open a mail app), no custom photo library (a browser cannot read the phone's Recents), and today's date drawn in the browser so the viewer's own day is right.

The runner up for the accent was Cinnamon (calmer), and for Settings it was one restyled page (fewer routes).

## Evidence: accent contrast

Contrast ratios measured against the plain gray backgrounds (light `#fafafa`, dark `#121212`), recomputed 2026-11-19:

| Pair | Ratio |
|---|---|
| Light accent `#c2410c` on background `#fafafa` | 4.96 |
| White on light accent | 5.18 |
| Light accent hover `#9a3412` on background | 7.0 |
| Dark accent `#f58a3a` on background `#121212` | 7.65 |
| Dark accent hover `#f9a561` on background | 9.44 |
| Dark accent on card `#1c1c1c` | 6.96 |
| Light accent on raised `#f2f2f2` | 4.63 |
| Light accent on soft tint `#fef2e6` | 4.7 |
| Dark accent on soft tint `#3b2314` | 5.97 |
| Dark foreground `#f5f5f5` on welcome top `#a8440f` | 5.51 |
| Light foreground `#1a1a1a` on welcome top `#f59e5b` | 8.23 |

Light danger `#a3261b` and the light accent are close in color (1.38 to 1), which is why an error never relies on color alone.

### Update 2026-11-19: light theme

The light theme moved to soft grays (background `#f0f0f0`, card `#fafafa`, raised `#ebebeb`) so cards stand out from the page, with a deeper accent `#b83c09`. Contrast measured on these values:

| Pair | Ratio |
|---|---|
| Light accent `#b83c09` on background `#f0f0f0` | 5.00 |
| Light accent on card `#fafafa` | 5.45 |
| Light accent on raised `#ebebeb` | 4.78 |
| Light accent on soft tint `#fef2e6` | 5.17 |
| White on light accent | 5.69 |
| Light muted `#5f5f5f` on background | 5.60 |
| Light border strong `#7c7c7c` on background (non text) | 3.66 |
| Light accent hover `#9a3412` on background | 6.41 |

The engineer chose the layout changes of this update (plain Hearth, hidden bars, page titles in the top bar, trimmed profile and Settings, rounder corners). The earlier table above is kept as history and its light rows are replaced by this one.

### Update 2026-11-20: phone polish

You tested the installed app on an iPhone and reported a blurred top bar, a keyboard covering the Echo field, a laggy and wrong swipe between Hearth and Circle, and a tab bar that changed late. The calls made:

- **Pager over route changes.** The first swipe navigated after the drag ended, so the next page was not there yet. Rendering both tab pages together is the only way to show them side by side. Runner up: a snapshot of the other page, which cannot work because there is nothing to snapshot before it loads.
- **Passive touch with `touch-action: pan-y`.** A blocking touch handler on the whole page made iOS wait for our code on every touch, which was a main cause of lag. Only the two thin edge strips block.
- **Apple fluid interface rules.** One to one tracking, rubber band, release speed projection, a critically damped spring starting at the finger's speed, and catching the motion mid flight (WWDC "Designing Fluid Interfaces").
- **Shared tab store.** Next's pathname lagged behind the page on screen after `replaceState`, so the tab bar and title read the pager's own choice. The store also holds the tab being headed to so they change during the slide.
- **Status bar style `default`.** The `black-translucent` style drew a gray blurred band over the light page that reached the top bar's icons. The cost is that the strip follows the phone's setting, not the app's theme. Runner up: keep `black-translucent` and add more top padding, which leaves the gray band.
- **Sheet padding under the keyboard.** Lifting the sheet left a gap showing the page; padding the sheet's own bottom by the keyboard height fills it.
- **Build check.** The first pager commit called `usePathname` in a component wrapping dynamic routes and failed the production build, so no fix reached your phone. Tests did not catch it.

### Update 2026-11-21: speed

Pages felt slow on a phone in India. Findings: the Vercel functions ran in Washington while the Atlas cluster is in Mumbai (each database call paid about 200 ms, and a page makes five or six), now moved to `bom1`; the photo bucket is in B2 US East and B2 has no Asia region, so photos are far (open, see Follow up); and the 180 ms page fade added in the 2026-11-20 update delayed every page change, so it was removed. Not done on purpose: running the Hearth queries in parallel and loading Circle only on demand, because with the database in the same region they would save under about 100 ms and complicate working code.
