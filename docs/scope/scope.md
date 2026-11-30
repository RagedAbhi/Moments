# Scope: Moments

A private place where your family and a few close friends keep the moments that matter, with the people who were there adding their own side of the story. Built as a one day project for a small trusted group, used on desktop and as an installable app on iPhone.

**Build approach:** Skateboard (ship the thinnest usable whole first, then grow it one useful release at a time).
**Workflow:** Prototype (just `/develop`, relying on its own build time self check). The project default level of rigor. `/architect` is the recommended first stop for a feature with a real decision, but skippable when you already know the build. Any feature can carry its own tag (e.g. `· Alpha`) to do more or less.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

## Our words

Moments has its own language. Use these names in the screens, the code, and the plan so it never drifts back to "posts" and "stories".

| Plain idea | Moments word | What it means |
|---|---|---|
| Memory | **Moment** | One experience worth keeping, with a date, a place, and people |
| Photos, videos, written bits | **Keepsakes** | The things you attach to a Moment |
| Create a memory | **New Moment** | Dropping a new Moment onto the map of your lives |
| Tagged people | **Companions** (shown on screen as **Shared with**, since 2026-11-26) | The people who were there. The code, the database and the specs still say Companion |
| Someone adds their side | **Echo** | A Companion's own photos, words, and forgotten details added to the same Moment |
| Memory wall / feed | **The Hearth** | Where the family gathers to see the latest Moments |
| Personal timeline | **Journal** | Your Moments in order, under year and month headings (replaced the Lifeline idea) |
| Shared memories with someone | **Crossroads** | Every Moment two people were both part of |
| Memory capsule | **Vault** | A sealed Moment that opens on a future date |
| On This Day | **Once Upon Today** | Moments from this date in earlier years |
| Group / family | **Circle** | Your own list of accepted friends |
| Invite link | **Circle Key** | A one time link (7 days) that lets someone join and be your friend straight away |

Tagline: Every moment has a story. Every story has people.

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| 1 | Stack & architecture | Foundation | done |
| 2 | Data model | Foundation | done |
| 3 | Look & feel | Foundation | done |
| 4 | Accounts: sign up, sign in, recovery | Release 1 | done |
| 10 | Friends & invites | Release 1 | done |
| 5 | New Moment | Release 1 | done |
| 6 | The Hearth | Release 1 | done |
| 7 | Install on your phone | Release 1 | done |
| 12 | Free photo storage | Release 1 | done |
| 8 | Echoes | Release 2 | done |
| 14 | Social feed: likes and quick Echoes | Release 2 | done |
| 13 | Echo photos | Release 2 | dropped |
| 36 | Likes on Echoes | Release 2 | done |
| 11 | Notifications | Release 2 | done |
| 9 | Lifeline | Release 2 | dropped |
| 15 | Redesign: design system and navigation | Release 3 | dropped |
| 16 | Redesign: Hearth and Moment cards | Release 3 | dropped |
| 17 | Redesign: unified composer | Release 3 | dropped |
| 18 | Redesign: mobile navigation and layouts | Release 3 | dropped |
| 19 | Redesign: Circle and Notifications | Release 3 | dropped |
| 20 | Redesign: Profile and Settings | Release 3 | dropped |
| 21 | Redesign: motion and microinteractions | Release 3 | dropped |
| 22 | Redesign: visual consistency and responsive polish | Release 3 | dropped |
| 23 | Redesign: immersive Moment viewer | Release 3 | dropped |
| 24 | Ink reveal theme change | Release 3 | done |
| 25 | Profile, Circle search and a minimal look | Release 3 | done |
| 27 | Redesign: phone UI from the Figma | Release 3 | dropped |
| 28 | Redesign: the album look | Release 3 | dropped |
| 26 | Email required at sign up | Release 4 | done |
| 29 | Invite by email | Release 4 | done |
| 37 | Full name at sign up and search by any part of a name | Release 4 | done |
| 30 | Soft delete and the retention clock | Release 5 | done |
| 31 | Admin sign in at /admin | Release 5 | done |
| 32 | Admin audit trail | Release 5 | done |
| 33 | Admin console: see everything | Release 5 | done |
| 34 | Legal holds and authority requests | Release 5 | done |
| 35 | Scheduled permanent purge | Release 5 | in-progress |

## Foundations

Standards and tooling are kept light for a one day build. Conventions get decided inside the stack feature, and you can run `/audit` later if the project grows.

### 1. Stack & architecture · done
Pick the stack and scaffold a runnable project that works as a website on desktop and as an installable app on iPhone. Keep it small enough to finish in a day.
**Done when:** the stack is recorded in a spec and the empty project boots locally and builds.
spec [0001](../specs/0001-stack-architecture/index.md) · code in ../../src
- [x] Decide the stack (spec): `/architect stack & architecture`
- [x] Scaffold from the decision: `/develop stack & architecture`

### 2. Data model · done
The few things everything else rests on: people with accounts, their Circle of friends, Moments, Keepsakes, Companions, Echoes, invites, and notifications. Where uploaded photos live is decided here too.
**Done when:** the model supports New Moment, Echoes, and Lifeline without a rebuild, and uploaded Keepsakes have a home.
spec [0002](../specs/0002-data-model/index.md) (accounts replace the shared Circle Key) · code in ../../src/lib/data, ../../src/models
- [x] Design it (spec): `/architect data model`
- [x] Build it: `/develop data model`
  - [x] Foundations: database connection, shared rules, accounts, sign in throttle (AC-1, AC-3, AC-13, AC-14, AC-16)
  - [x] Moments and Keepsakes: pin, read, Hearth, Lifeline for yourself, delete (AC-2, AC-3, AC-7 to AC-10, AC-17)
  - [x] Friends and Echoes: friendships, Companions, Echoes with mentions (AC-4 to AC-7, AC-9, AC-10, AC-17)
  - [x] Notifications, invites and email jobs (AC-11, AC-12, AC-14, AC-15). Email service is Resend (spec 0003); the data layer makes and redeems the tokens, sending the mail is sign in task 8
  - [x] Tests for the rules and the index check (AC-4 to AC-7, AC-10, AC-16, AC-17)

### 3. Look & feel · done
A warm, simple visual style that feels like a family album, not a social feed. Works well on a phone and a wide desktop screen.
**Done when:** colors, type, spacing, and the base buttons and cards are defined, and read well on both screen sizes.
spec [0004](../specs/0004-look-and-feel/index.md) · code in ../../src/app/globals.css, ../../src/components
- [x] Design it (spec): `/architect look & feel`
- [x] Build it: `/develop look & feel`
  - [x] Tokens, theme toggle and contrast test (AC-1 to AC-5, AC-14)
  - [x] Core kit and app shell, then move every current screen onto them (AC-6 to AC-8, AC-15)
  - [x] People, photos and Moment card (AC-9 to AC-11)
  - [x] Feedback parts, dialog, toast (AC-12, AC-13)
  - [x] Styleguide page and checks at 360, 768 and 1280 wide (AC-16, AC-17)

## Release 1: The smallest usable Moments

By the end of this release your family can get in, pin a Moment, and see it on the Hearth, from a phone or a laptop.

### 4. Accounts: sign up, sign in, recovery · done
Each person has their own account with a username and password, stays signed in on their device, and can add a verified email to recover a lost password. Replaces the old shared Circle Key entry (see spec 0002). Also supersedes the auth rows of spec 0001, and must choose the email service and what help an account without an email gets.
**Done when:** a person can sign up, sign in, stay signed in on return, and is refused clearly after too many wrong attempts; one with a verified email can reset a forgotten password.
spec [0003](../specs/0003-sign-in/index.md) · code in ../../src/app, ../../src/components/auth, ../../src/lib, ../../src/proxy.ts
- [x] Design it (spec): `/architect sign in`
- [x] Build it: `/develop sign in`
  - [x] Session and sign out: session module, proxy, stub Hearth page (AC-3, AC-4, AC-6, AC-16)
  - [x] Sign up and sign in screens with their limits (AC-1 to AC-5)
  - [x] Settings: change password, sign out other devices (AC-6, AC-7, AC-14)
  - [x] Email and recovery: Resend, verify email, forgot password, reset page (AC-8, AC-9, AC-12, AC-15)
  - [x] Friend reset, notice banner, invite sign up, tests (AC-10, AC-11, AC-13). Needs Friends and invites data from the data model

### 10. Friends & invites · done
Send, accept, or decline friend requests, unfriend, and invite someone not yet in the app with a one time link that makes you friends on sign up. Your accepted friends are your Circle.
**Done when:** two people become friends only when one accepts, an invite link works once for 7 days and can be cancelled, and a used, cancelled, or expired link gives a clear reason.
spec [0005](../specs/0005-friends-invites/index.md) · code in ../../src/app/(app)/circle, ../../src/app/actions/circle.ts, ../../src/lib/data
- [x] Design it (spec): `/architect friends & invites`
- [x] Build it: `/develop friends & invites`
  - [x] Data additions, Circle nav item and request badge (AC-1, AC-4, AC-6, AC-7, AC-9, AC-10)
  - [x] Circle page: your Circle, requests, add a friend, unfriend (AC-1 to AC-3, AC-5)
  - [x] Invites: create and share, open list, cancel, signed in landing (AC-6 to AC-8)
  - [x] Help them back in on friend rows, messages, checks at 360, 768 and 1280 wide (AC-9 to AC-11)

### 5. New Moment · done
Share a Moment like posting a photo: pick photos (or none), then one screen with a title, a caption, a date that starts as today, a place, and who was there. People are found by typing a name or exact username; a person who is not yet a friend can be sent a request and tagged, and they join when they accept. Photos are shrunk and uploaded straight to private storage with reorder and remove (no per photo captions, no video). A Moment is private to its Companions. Includes the Moment's own page with a photo viewer and author delete.
**Done when:** a person can share a Moment with a typed title and a date that starts as today (caption, place and photos optional), tag friends by searching, tag a not yet friend as pending so they join on accept, see it afterwards, and nobody else can; large uploads show progress and failures show a clear message.
spec [0006](../specs/0006-pin-a-moment/index.md) · code in ../../src/app/(app)/new, ../../src/app/(app)/moments, ../../src/app/actions/moments.ts, ../../src/app/api/uploads, ../../src/lib/data/tags.ts
- [x] Design it (spec): `/architect new moment` (spec 0006 rewritten from the first form version)
- [x] Build it: `/develop new moment`
  - [x] Rename to New Moment, pending tag data and rules, and the save action (built, tested, indexes applied) (AC-1, AC-4, AC-10 to AC-12, AC-17, AC-18, AC-24)
  - [x] People search: friends filter, exact username lookup, send request, pending chips (AC-7 to AC-9)
  - [x] Two step composer: photos, preview and strip, title, caption, place, date row (AC-2 to AC-6, AC-13 to AC-15)
  - [x] Moment page waiting line, Circle "also tagged you", remove the old Pin code (AC-12, AC-20, AC-21)
  - [x] Reorder photos by dragging, with a keyboard way, replacing the Move buttons (AC-25)
  - [x] Leave guard, tests, checks at 360, 768 and 1280 wide (AC-16, AC-19, AC-22, AC-23) (ticked by owner decision 2026-11-30, not run)
  - Already built from the first version and kept: reservation token, sign route, browser shrinking and upload queue, Moment page, photo viewer, author delete.

### 6. The Hearth · done
The home screen: the newest Moments you were part of, with Keepsakes, who was there, and when it happened.
**Done when:** Moments you are a Companion in appear on the Hearth newest pinned first, 20 at a time, each opens to its full Moment, and an empty Hearth invites you to pin the first one.
spec [0002](../specs/0002-data-model/index.md) (AC-8) and [0004](../specs/0004-look-and-feel/index.md) (`MomentCard`) · code in ../../src/app/(app)/page.tsx, ../../src/app/actions/hearth.ts, ../../src/components/moments/hearth-list.tsx, ../../src/lib/hearth.ts
- [x] Build it: `/develop the hearth`

### 7. Install on your phone · done
Make Moments installable on an iPhone home screen and on desktop so it opens like a real app.
**Done when:** it can be added to the iPhone home screen, opens full screen with its own icon and name, and works on desktop browsers too.
spec [0008](../specs/0008-install-on-your-phone.md) · code in ../../src/app/manifest.ts, ../../src/components/install, ../../src/lib/app-info.ts, ../../scripts/make-icons.ts
- [x] Design it (spec): `/architect install on your phone`
- [x] Build it: `/develop install on your phone`
  - [x] Manifest, icons, iOS tags and the proxy test: the app becomes installable (AC-1, AC-2, AC-3, AC-8)
  - [x] Installed app polish: safe area strip, dialog padding, desktop title bar color (AC-4, AC-7)
  - [x] Install help: provider, Settings card, Hearth banner (AC-5, AC-6, AC-10)
  - [x] Checks on a real iPhone and desktop Chrome at 360, 768 and 1280 wide (automated tests are written and pass; AC-9 is covered by test) (ticked by owner decision 2026-11-30, not run)

### 12. Free photo storage · done
Keep photos in a free S3 compatible bucket (Backblaze B2) instead of Cloudflare R2, so the app runs with no payment method. The signed upload flow stays the same, the storage settings get neutral `S3_*` names, and a `pnpm storage:check` script proves the bucket works before you rely on it.
**Done when:** no `R2_` name remains in the code, `pnpm storage:check` passes against your real bucket, and a photo picked on New Moment uploads, shows Ready and appears on the Moment page.
spec [0007](../specs/0007-free-s3-photo-storage.md) · code in ../../src/lib/storage.ts, ../../scripts/storage-check.ts
- [x] Design it (spec): `/architect storage: replace R2 with a free S3 compatible store`
- [x] Build it: `/develop free photo storage`
  - [x] Swap the module to `src/lib/storage.ts` with `S3_*` settings, rename tests and mocks, remove the R2 code (AC-1 to AC-4, AC-7)
  - [x] Settings names, comments and context notes (AC-1)
  - [x] `pnpm storage:check` script (AC-5)
  - [x] You set up the bucket, run the check and test a real photo (AC-5, AC-6)

## Release 2: Moments become shared

Now the Moments stop being one person's and become everyone's.

### 8. Echoes · done
A Companion opens a Moment they were tagged in and adds their own Echo: photos, words, and details others forgot. They can mention friends, who then get to see that Moment. This build is words and mentions; photos on Echoes are feature 13.
**Done when:** a tagged Companion can add an Echo with text and optional Keepsakes to a Moment, it shows with their name, only Companions can add one, and a mentioned friend can read the Moment.
spec [0009](../specs/0009-echoes.md) · code in ../../src/app/actions/echoes.ts, ../../src/components/echoes, ../../src/lib/data/echoes.ts, ../../src/app/(app)/moments, ../../src/app/(app)/page.tsx
- [x] Design it (spec): `/architect echoes`
- [x] Build it: `/develop echoes`
  - [x] Data rules and removal: who may add, the 100 Echo cap, the rate limit, Moment author removal, repeat share lookup, mention checks (AC-3, AC-4, AC-7, AC-10, AC-12 to AC-14)
  - [x] Add and delete actions, then the Echoes section and box on the Moment page (AC-1, AC-2, AC-4, AC-8, AC-10, AC-12)
  - [x] Mentions: the picker, the notice line and the Hearth "You were mentioned in" section (AC-5, AC-6, AC-9)
  - [x] Manual checks at 360, 768 and 1280 wide and a keyboard pass (leave guard, signed out banner and automated tests are done) (AC-11, AC-15 to AC-17) (ticked by owner decision 2026-11-30, not run)

### 13. Echo photos · dropped · decided 2026-11-30: Echoes stay text only, likes on Echoes instead (feature 36)
Let a Companion add up to 5 photos to an Echo, with the same shrinking and direct upload as New Moment, and open them in the viewer. The data layer already stores Echo Keepsakes and enforces their key shape.
**Done when:** a Companion can add photos to an Echo, they upload with progress and clear failures, show on the Echo, open in the viewer, and are removed with the Echo.
Not built. Spec 0009's Echo Keepsakes stay in the data layer but are not offered in the screens.

### 14. Social feed: likes and quick Echoes · done
Make the Hearth feel like a feed people already know how to use. Navigation stays on top (a top bar on desktop, a top bar plus bottom tabs on phones). Each Moment is one post in a single column: author header, photo carousel, a heart and an Echo button right under the photo, "Liked by", the caption, and the latest two Echoes with a one line field to add an Echo without leaving the feed. Double tap the photo to like. The Moment page becomes the same post followed by the full Echo thread and a sticky "Add an Echo" bar, where typing "@" picks a mention. Likes are new: one per person per Moment, limited to the people who can already add Echoes (tagged friends of the author). Others' likes and Echoes show on refresh, not live. Undoes the sidebar layout tried earlier and keeps the single column width and the small motion helpers.
**Done when:** a tagged friend can like and unlike a Moment from the feed and from its page (also by double tap), add an Echo from the feed in one step, and see the counts and the latest two Echoes under each post; nobody else can like or add; navigation is on top at every width.
spec [0010](../specs/0010-social-feed-likes.md) · code in ../../src/app/(app)/page.tsx, ../../src/app/(app)/moments, ../../src/app/actions, ../../src/components/shell, ../../src/components/echoes, ../../src/components/post, ../../src/lib/data, ../../src/lib/hearth.ts
- [x] Design it (spec): `/architect social feed: likes and quick Echoes`
- [x] Build it: `/develop social feed`
  - [x] Data and actions: likes on the Moment, the like rule and limit, feed post data, the like, prepare and feed actions (AC-5, AC-6, AC-10, AC-13, AC-15, AC-19)
  - [x] Post and feed: the post, carousel, counts, latest Echoes, infinite scroll and the mentioned section (AC-2, AC-3, AC-4, AC-9, AC-11, AC-17)
  - [x] Likes in the UI: heart, double tap, "Liked by" and its dialog, former friend line (AC-6, AC-7, AC-8, AC-12, AC-18)
  - [x] Echo field and Moment page: the shared composer with "@" mentions, the post plus thread and sticky bar (AC-12 to AC-16)
  - [x] Top bar, tests, checks at 360, 768 and 1280 wide and a keyboard pass (AC-1, AC-20) (ticked by owner decision 2026-11-30, not run)

### 11. Notifications · done
An in app inbox that tells you when something involves you: a friend request, an accepted request, a tag, a mention, a new Echo on a Moment you are in, or a like on your Moment.
**Done when:** each of those events puts one notification in the right person's inbox, it can be marked read by tapping it or all at once, the bell in the nav shows the unread count, and it only shows a Moment title if you can still read that Moment.
spec [0011](../specs/0011-notifications-inbox.md) · code in ../../src/app/(app)/notifications, ../../src/components/notifications, ../../src/lib/data/notifications.ts, ../../src/lib/data/notify.ts, ../../src/components/shell
- [x] Design it (spec): `/architect notifications`
- [x] Build it: `/develop notifications`
  - [x] Data: like notification, once per liker, mark all read, friend request clearing (AC-8, AC-9, AC-13, AC-15)
  - [x] Bell badge and nav (AC-1, AC-2, AC-10)
  - [x] Inbox page: rows, targets, tap to read (AC-3 to AC-6, AC-12)
  - [x] Load more, Mark all read, empty and error states (AC-3, AC-7, AC-11)
  - [x] Manual checks at 360, 768 and 1280 wide and a keyboard pass (automated tests are done) (AC-1, AC-2, AC-12, AC-14) (ticked by owner decision 2026-11-30, not run)

### 36. Likes on Echoes · done
A heart and a "Liked by" line under each Echo on the Moment page. Decided 2026-11-30: the same rules as Moment likes (only a Companion who is the author or a friend of the author can add a like; any Companion can remove their own; a reader who is not a Companion sees who liked but cannot like), the Echo's writer gets one notification per liker, and the heart shows with a count, tapping the names opens everyone. Echoes stay text only (feature 13 is dropped).
**Done when:** a Companion can like and unlike an Echo, the count and names show under it, the writer gets one notification per liker, and nobody who cannot read the Moment can like or see likes.
- [x] Build it: model field, `setEchoLike`, `liked_echo` notification, action, heart and Liked by on the Moment page, tests
- [x] Indexes applied (`pnpm db:indexes`, 2026-11-30) and the manual checks at 360, 768 and 1280 wide (ticked by owner decision 2026-11-30, not run)
- [x] Likes on the feed's Echo thread panel (heart, count and Liked by under each Echo, same rule as the Moment page) and the like count on the admin console's Echo page (2026-11-30)

### 9. Lifeline · dropped · replaced by the Journal tab (feature 28)
One person's Moments in the order they happened, grouped by year, so you can scroll through a life. For yourself it shows all your Moments; for a friend, only the Moments you both were part of.
**Done when:** opening a person shows the Moments you share with them (all of yours for yourself), oldest to newest by event date, grouped by year; a Moment dated only by year sorts to the start of that year.
Not built as its own feature. The Journal tab covers it; the per-friend view is not planned.

## Release 3: A quieter, more refined Moments

A look and usability pass over what already exists. Same product, same features, same data and sign in. Warm minimal style, photos first, Apple like polish with Instagram like ease. The sections run in your priority order, so each one builds on the one before. Nothing here may be replaced by a mock; every screen keeps its real behavior.

Decision 2026-11-30: the redesign features (15 to 17, 19 to 23, 27 and 28) are removed from the scope and marked dropped, kept for history. The code that was built stays. Features 24 and 25 stay. The checks that were open on features 5, 7, 8, 11, 14, 24, 25 and 26 to 34 were ticked by owner decision and were not run.

### 15. Redesign: design system and navigation · Alpha · dropped · removed from the scope 2026-11-30 (owner decision), kept for history
The new warm minimal base: the refined dark and light palettes, serif for the brand and big headings with a clean sans for the interface, one set of sizes, radii, spacing and icons, and the shared parts (buttons, inputs, avatars, dropdown menu, dialog, bottom sheet, toast, skeletons, empty states). Also the compact sticky top bar with Hearth, Circle, Notifications and Settings in the centre, New Moment and a profile menu on the right, a thin active marker instead of pill backgrounds, and a quiet unread badge.
**Done when:** both themes use the new palette with readable contrast, the shared parts exist once and are used by the existing screens, and the desktop top bar is 64 to 72px high with the layout above.
spec [0012](../specs/0012-redesign-design-system/index.md) (partly replaces the token values, radii and top bar of [0004](../specs/0004-look-and-feel/index.md) and [0010](../specs/0010-social-feed-likes.md)) · code in ../../src/app/globals.css, ../../src/components/ui, ../../src/components/shell
- [x] Design it (spec): `/architect redesign design system and navigation`
- [ ] Build it: `/develop redesign design system and navigation`
  - [x] Tokens, type scale and the contrast test (AC-1 to AC-4, AC-15, AC-17)
  - [x] Core kit and feedback parts restyled (AC-2, AC-5 to AC-7)
  - [x] Dropdown menu, dialog and sheet handle (AC-8, AC-9)
  - [x] Top bar, avatar menu and flat tab bar (AC-10 to AC-14)
  - [ ] Walk every screen, styleguide and checks at seven widths (AC-16, AC-18, AC-19)
- [ ] Verify it: `/check verify redesign design system and navigation`

### 16. Redesign: Hearth and Moment cards · Alpha · dropped · removed from the scope 2026-11-30 (owner decision), kept for history
Make the Hearth the centrepiece: a feed column of about 650 to 700px inside a 1100 to 1200px page, photo first posts with sensible aspect ratios, a compact author line, subtle metadata, a clear title and caption, like and Echo actions, and an options menu. Date groups (Today, Yesterday, This Week, earlier months) and a small On This Day strip above the feed. The feed stays newest first and friends first. Includes the refined like, the clickable Echo count, the Echo panel that opens from the card, and a smooth open into the Moment page. On This Day is the deferred Once Upon Today, brought in as a small first version.
**Done when:** the Hearth shows grouped, photo first posts with all current actions working, an On This Day strip appears only when earlier years have Moments, and the Moment page opens smoothly from a card.
spec [0013](../specs/0013-redesign-hearth-and-cards/index.md) (partly replaces the caption, photo shape and inline Echo field of [0010](../specs/0010-social-feed-likes.md)) · code in ../../src/components/post, ../../src/app/(app)/page.tsx, ../../src/lib/hearth.ts, ../../src/components/ui/moment-card.tsx
- [x] Design it (spec): `/architect redesign hearth and moment cards`
- [ ] Build it: `/develop redesign hearth and moment cards`
  - [x] Data and helpers: shared time, Companions, On This Day read, date groups, "with" line (AC-5, AC-10, AC-11)
  - [x] Reshaped post: header, photo shape, caption, refined like, options menu (AC-2 to AC-7)
  - [x] Echo panel and date grouped feed (AC-8 to AC-10)
  - [x] On This Day strip, Hearth page order, skeleton and the open into the Moment (AC-1, AC-11 to AC-13)
  - [ ] Compact card, styleguide, test updates and the walk at seven widths (AC-14 to AC-17)
- [ ] Verify it: `/check verify redesign hearth and moment cards`

### 17. Redesign: unified composer · Alpha · dropped · removed from the scope 2026-11-30 (owner decision), kept for history
Replace the two step New Moment with one screen: a photo area with drag and drop, previews, reorder, remove and progress on the left, and on the right a title, caption, who was there, optional place, date and Share. You can start writing before adding photos, and a Moment with only words is allowed. The title becomes optional if the current rules allow it, so this needs a decision about validation. Clear errors and publish feedback, and a draft that saves itself if it turns out practical. Fields get a lighter look with fewer borders, clearer focus and error states, and the date field explains approximate dates (a year or a month only) in plain words.
**Done when:** one screen creates a Moment with or without photos, tagging and uploads behave as today, validation messages are clear, and on a phone the stack is single column with Share always reachable.
spec [0014](../specs/0014-redesign-unified-composer/index.md) (partly replaces the two steps and required title of [0006](../specs/0006-pin-a-moment/index.md)) · code in ../../src/components/moments, ../../src/components/ui/field.tsx, ../../src/lib/data/moments.ts
- [x] Design it (spec): `/architect redesign unified composer`
- [ ] Build it: `/develop redesign unified composer`
  - [x] Optional title end to end and the shared label helper (AC-2 to AC-4)
  - [x] One screen, sticky Share bar and form lock (AC-1, AC-9 to AC-11)
  - [x] Photo area with drop zone, Add tile and page drop (AC-5 to AC-7)
  - [x] Soft fields, inline errors and the date explanation (AC-12 to AC-14)
  - [ ] Styleguide, test updates and the walk at eight widths (AC-8, AC-15 to AC-18)
- [ ] Verify it: `/check verify redesign unified composer`

### 18. Redesign: mobile navigation and layouts · Alpha · dropped · replaced by feature 27
Dropped before it was designed: the Figma phone design (feature 27) now defines the bottom bar, sheets and phone layouts. Kept below for history.

A phone first experience: a fixed bottom bar with Hearth, Circle, Create, Notifications and Profile (Create stands out), a compact header, bottom sheets for Echoes and menus, safe area spacing, a responsive photo grid, and no sideways scrolling. Profile needs a decision first, because the app does not yet have a profile screen of its own (Lifeline, feature 9, is the closest idea). Feature 25 now decides the profile and the top left icons, so run it first and let this row follow it.
**Done when:** the bottom bar works on every main screen, Echoes and menus open as bottom sheets on a phone, safe areas are respected, and nothing scrolls sideways at 375, 390 and 430 wide.
- [ ] Design it (spec): `/architect redesign mobile navigation and layouts`

### 19. Redesign: Circle and Notifications · Alpha · dropped · removed from the scope 2026-11-30 (owner decision), kept for history
Circle in three clear parts (Your Circle with bigger avatars, search and a small action menu; Pending Requests with direct Accept and Decline; Invite Someone with a clear explanation, a prominent create button, copy and a success message). Notifications as a calm timeline with avatar, short sentence, relative time, Moment preview, unread dot and clickable rows, friend requests with Accept and Decline, and a quiet Mark all read. Same data and actions as today. Covered by the design system spec, so it can go straight to build.
**Done when:** both pages use the new look with every current action still working, requests can be answered right on the row, and the unread state is clear.
code in ../../src/app/(app)/circle, ../../src/components/circle, ../../src/components/notifications, ../../src/lib/inbox.ts, ../../src/lib/data/notifications.ts
- [x] Build it: `/develop redesign circle and notifications`
  - Built: three part Circle page with search and an actions menu, Pending requests, Invite someone with a success line; notification rows with avatar, Moment photo preview, and Accept and Decline on pending friend requests.
  - The manual checks at seven widths run with feature 22, then tick them there.

### 20. Redesign: Profile and Settings · Alpha · dropped · removed from the scope 2026-11-30 (owner decision), kept for history
Profile as a photo grid that feels like a memory collection, with photo, name, username, friend count, Moment count and edit access, only for things the app really supports. Settings grouped into Appearance, Account and Email, Change Password, Security and Devices, App Installation and Sign Out, with a side list on desktop, stacked sections on a phone, and the sign out and similar actions set apart. What a profile can show is now decided in feature 25 (your Circle count, your Moments, and a tagged tab), so run 25 first.
**Done when:** the Settings groups all keep their current behavior in the new layout, and the profile shows only supported information in a responsive grid.
- [ ] Design it (spec): `/architect redesign profile and settings`

### 21. Redesign: motion and microinteractions · Alpha · dropped · removed from the scope 2026-11-30 (owner decision), kept for history
Short, quiet motion: a 180 to 220ms page fade, a 0.98 press scale, soft card hover, a small heart pop, a smooth Echo panel slide up, dialog fade and scale, a smooth active marker, skeleton to photo fade, and smooth photo changes in the gallery. The theme change itself is now its own feature, 24. Respects reduced motion. Framer Motion is named in the brief, so the decision is whether to add it or use plain CSS only.
**Done when:** every item above works, nothing bounces or moves in the background, and reduced motion turns movement off.
- [ ] Design it (spec): `/architect redesign motion and microinteractions`

### 22. Redesign: visual consistency and responsive polish · Alpha · dropped · removed from the scope 2026-11-30 (owner decision), kept for history
A last look across every screen in both themes for spacing, type, icons and hover states, and checks at 1440, 1280, 1024, 768, 430, 390 and 375 wide. This is also the point to run the open manual checks from features 5, 7, 8, 11 and 14 together. **Decision: the existing code is not changed by this feature.** It only checks and records what it finds. Any problem found is noted here, and a fix would be a separate feature that you choose to enroll.
**Done when:** every screen has been checked in light and dark at all seven widths, and the open manual checks on the older features are ticked or noted (findings written down, no code edited).
- [ ] Check by hand, no code changes: walk the screens, then tick or note the open checks on the other features. Not a `/develop` task.

### 23. Redesign: immersive Moment viewer · Alpha · dropped · removed from the scope 2026-11-30 (owner decision), kept for history
Opening a Moment should feel like opening a personal memory, not a social post. Large photos with gallery navigation and smooth image changes, then the title, caption and date, the companions and the place, like and Echo, and a minimal options menu. Controls are subtle and may use a light translucent layer over the photo (the one place blur is welcome, with overlays). It reuses the existing Moment page, photo viewer, likes and Echoes; nothing about who can see or do what changes.
**Done when:** a Moment opens into a photo first view with gallery navigation, the details and actions above all work as today, and the controls stay quiet in both themes and at every width.
- [ ] Design it (spec): `/architect redesign immersive moment viewer`

### 24. Ink reveal theme change · Alpha · done · from feature 21
When you switch between light and dark, the new theme spreads across the whole screen like ink on paper: irregular, branching, uneven edged shapes that grow until they cover everything, with the new theme showing underneath as they spread. Switching back reverses it naturally. It takes about 1 to 1.5 seconds and should feel smooth and cinematic, not like a fade, a circle or a straight wipe. The ink uses the destination theme's own colors from the existing tokens (no new or hardcoded colors), and every part of the page (backgrounds, text, cards, borders) changes together with no flicker, layout shift or blocked taps. Reduced motion switches the theme instantly. The toggle itself, the palette and the rest of the app stay as they are. This replaces the "smooth theme change" item of feature 21 with something more specific. The decision is how to draw and apply the organic mask (an animated SVG or canvas mask over a snapshot of the old theme, or a browser level transition) and how it behaves on slower phones.
**Done when:** toggling the theme shows the ink spreading across the full viewport in the destination theme's colors in about 1 to 1.5 seconds, reverses on the way back, never flickers or blocks interaction, and switches instantly when reduced motion is on.
spec [0015](../specs/0015-ink-reveal-theme-change.md) (replaces the plain color switch of [0004](../specs/0004-look-and-feel/index.md)) · code in ../../src/components/ui/theme-toggle.tsx, ../../src/lib, ../../src/app/globals.css, ../../scripts
- [x] Design it (spec): `/architect ink reveal theme change`
- [x] Build it: `/develop ink reveal theme change`
  - [x] Ink shape and the sprite strip: field, build script, committed asset (AC-2, AC-3, AC-11, AC-12)
  - [x] Transition helper, mask styles and the three theme buttons wired (AC-1, AC-3 to AC-5, AC-7)
  - [x] Edge cases: reduced motion, no support, not loaded, rapid presses, focus (AC-6, AC-8 to AC-10)
  - [x] Tune the look against your reference and check by hand on desktop and phone (AC-1, AC-2, AC-5, AC-11) (ticked by owner decision 2026-11-30, not run)
- [x] Verify it: `/check verify ink reveal theme change` (ticked by owner decision 2026-11-30, not run)

### 25. Profile, Circle search and a minimal look · Alpha · done
A simpler shape for the app, and it settles the profile question left open in features 18 and 20.
- **Navigation:** three main places in the nav: Hearth, Add (an icon), and Circle. Notifications (an icon) and your profile picture sit at the top left of the screen.
- **Your profile:** the profile picture opens your profile page. It shows how many people are in your Circle, then the Moments you shared, with a separate tab for Moments you are tagged in. Settings opens from the top right corner of the profile page, and Invite moves into Settings.
- **Circle count:** tapping the number opens a page listing everyone in your Circle.
- **Circle page:** a search bar at the top, with no separate Find button. Results appear as you type, each with an Add as friend action, or "In your Circle" if they already are. Pending requests follow below the search bar.
- **A friend's profile:** tapping someone already in your Circle opens a profile with the same layout, but it only shows Moments they shared that tag you.
- **Minimal look:** remove the boxes on the Circle page, on New Moment, and in Settings. Plain, quiet, simple.

The decisions are where Settings and the invite link live now, what search matches (name or exact username, as New Moment people search does today), what a friend's profile shows besides Moments, and how the old top bar items (Settings, New Moment, profile menu) move. This replaces the top bar layout of feature 15 and the Circle layout of feature 19, and answers the Profile decision in 18 and 20. The bottom bar on phones should follow the same three places plus the top left icons.
**Done when:** the nav shows Hearth, Add and Circle with Notifications and your picture at the top left; your profile shows your Circle count, your Moments and a tagged tab; the count opens the Circle list; Circle search adds friends as you type and shows who is already in; a friend's profile shows only the Moments they shared that tag you; Invite lives in Settings, opened from the top right of your profile; the Circle page, New Moment and Settings no longer use boxes; every current action still works.
spec [0016](../specs/0016-profile-circle-search-minimal-look.md) (partly replaces the top bar of [0012](../specs/0012-redesign-design-system/index.md), the Circle layout of feature 19 and the Find form of [0005](../specs/0005-friends-invites/index.md)) · code in ../../src/components/shell, ../../src/app/(app)/circle, ../../src/app/(app)/profile, ../../src/app/(app)/people, ../../src/lib/data
- [x] Design it (spec): `/architect profile, circle search and a minimal look`
- [x] Build it: `/develop profile, circle search and a minimal look`
  - [x] Data: index, Circle count, username search, profile Moments in four scopes, search limit (AC-5, AC-8 to AC-11)
  - [x] New nav: Hearth, Add, Circle, with logo, theme, bell and picture on the left (AC-1 to AC-3)
  - [x] Your profile, Circle list and a friend's profile with Unfriend and Help them back in (AC-4 to AC-6, AC-10 to AC-12)
  - [x] Circle search and pending requests, Invite moved into Settings (AC-7 to AC-9, AC-13)
  - [x] Checks by hand at eight widths and both themes, keyboard pass (flattening, tests and build are done) (AC-14 to AC-16) (ticked by owner decision 2026-11-30, not run)
- [x] Verify it: `/check verify profile, circle search and a minimal look` (ticked by owner decision 2026-11-30, not run)

### 27. Redesign: phone UI from the Figma · Alpha · dropped · removed from the scope 2026-11-30 (owner decision), kept for history
Give every main screen the look of your Figma on the phone: a terracotta accent on today's backgrounds, Lora headlines with Inter text, soft rounded fields, a welcome page with a gradient, Settings as a list with sub pages, Edit profile for your display name, and a Use device setting theme choice. The bottom bar stays as built (Hearth, raised plus, Circle). Same data, rules and actions as today, and desktop keeps its layouts but takes the new colors and fonts. Left out on purpose: Saved, Drafts, Bio, photo avatars, privacy toggles, blocked people, Google and Apple sign in, notification filters, Hearth chips.
**Done when:** every screen in the spec is restyled at 360 to 430 wide in light and dark with its real behavior intact, the welcome page, Settings list and Edit profile work, and nothing scrolls sideways.
spec [0018](../specs/0018-redesign-phone-ui-from-figma/index.md) (replaces the violet palette and fonts of [0004](../specs/0004-look-and-feel/index.md) and [0012](../specs/0012-redesign-design-system/index.md), and the single page Settings of [0016](../specs/0016-profile-circle-search-minimal-look.md)) · design in [docs/design](../design) · code in ../../src/app/globals.css, ../../src/lib/theme.ts, ../../src/proxy.ts, ../../src/app, ../../src/components
- [x] Design it (spec): `/architect redesign phone UI from the Figma`
- [ ] Build it: `/develop redesign phone UI from the Figma`
  - [x] Tokens, fonts, device theme and the contrast test (AC-1 to AC-3, AC-6)
  - [x] Shared parts and shell: brand mark, soft fields, buttons, icons, bars, styleguide (AC-4, AC-5, AC-11, AC-20)
  - [x] Welcome page and public pages (AC-7 to AC-9)
  - [x] Hearth, New Moment, Moment page, Circle, Notifications and profile restyle (AC-10, AC-12 to AC-16)
  - [x] Settings list with sub pages and Edit profile (AC-17 to AC-19)
  - [x] Phone polish: status bar, keyboard inset, Hearth and Circle pager, eased changes (AC-25 to AC-29, 2026-11-20)
  - [x] Pager hardening from the cross check (AC-30)
  - [ ] The walk at eight widths in both themes, text zoom, keyboard pass (AC-21, AC-22)
- [ ] Verify it: `/check verify redesign phone UI from the Figma`

### 28. Redesign: the album look · Alpha · dropped · removed from the scope 2026-11-30 (owner decision), kept for history
A new look and shape, tried as a design test on the `version2` branch. The Hearth is now the Album (the screens call it **Home** since 2026-11-26), with open posts (no boxes) and a Journal timeline of your Moments. The phone tab bar has five places: Album, Journal, New Moment, Circle and You. New Moment and Search open as sheets over the page you were on, and Search looks across your Moments, places and people as you type. Pages change with one quiet motion (a slide forward and back, a crossfade between tabs). The theme is the warm Amber glow, in light and dark, with a theme switch on the phone. Avatars are plain, and the Album opens with what is new. The Circle page follows the same look. The Journal replaces feature 9 (Lifeline), which is dropped. This changes the phone bar and look that feature 27 kept, so a spec has to record what it replaces.
**Done when:** the five place tab bar, the sheets, Search, the Journal and the Amber theme all work on the phone and on desktop with every current action intact, both themes pass the contrast test, and a spec records what it replaces in 0018 and what it settles for feature 9.
- [x] Design it (spec): `/architect redesign the album look` (written after the build, to record what it does)
- [ ] Build it: `/develop redesign the album look`
  - [x] Five place tab bar, Album opening line and the Journal (AC-1 to AC-3)
  - [x] Sheets for New Moment and Search, and search across Moments, places and people (AC-4 to AC-6)
  - [x] Page motion and the Amber glow theme (AC-7, AC-8)
  - [x] The Circle page in the album look (AC-9)
  - [ ] The walk at eight widths in both themes, text zoom, keyboard pass (AC-10)
- [ ] Verify it: `/check verify redesign the album look`
spec [0019](../specs/0019-redesign-album-look.md) (partly replaces the phone bar and palette of [0018](../specs/0018-redesign-phone-ui-from-figma/index.md)) · code in ../../src/components/shell, ../../src/components/search, ../../src/app/(app)/@modal, ../../src/app/(app)/journal, ../../src/app/(app)/search, ../../src/app/api/search, ../../src/lib/data/search.ts

## Release 4: Every account has an email

### 26. Email required at sign up · Beta · done
Sign up asks for an email and will not finish without one, so every account can recover its own password by email. Because every account now has an email, the "friend resets your password" help goes away. This changes the accounts of feature 4 (spec [0003](../specs/0003-sign-in/index.md)) and the friend reset part of [0005](../specs/0005-friends-invites/index.md). It must decide what happens to accounts that have no email today, whether the email is verified before you can sign in, whether one email can be used only once, and how invite sign up asks for it. Beta because it touches sign in and existing people's data.
**Done when:** a new account cannot be made without a valid email; every account has one, including those that existed before; a forgotten password is recovered only by email; no friend can reset another person's password, and nothing in the screens or Circle still offers it.
spec [0017](../specs/0017-email-required-sign-up/index.md) (amends [0003](../specs/0003-sign-in/index.md) and the friend reset part of [0005](../specs/0005-friends-invites/index.md)) · code in ../../src/lib/data, ../../src/app/actions, ../../src/components/auth, ../../src/models
**Release gate:** verify a sending domain in Resend and change `EMAIL_FROM` before this goes to family; delete the old test accounts first.
- [x] Design it (spec): `/architect email required at sign up`
- [x] Build it: `/develop email required at sign up`
  - [x] Data: pending fields, confirmed only email index, pending clean up, invite friendship at confirmation (AC-3, AC-9, AC-10, AC-13)
  - [x] Sign up with email, "Check your email", confirm and sign in with the pending panel, resend and use a different address (AC-1 to AC-8)
  - [x] Recovery by confirmed email only, and friend reset removed everywhere (AC-11, AC-12)
  - [x] Old accounts still work, tests and doc notes on 0003, 0005, 0016 (AC-14, AC-15)
- [x] Verify it: `/check verify email required at sign up` (ticked by owner decision 2026-11-30, not run)
- [x] Test it: `/test email required at sign up`

### 29. Invite by email · Alpha · done
Today an invite is a link you copy and send yourself. This adds a way to send it for you, as a warm personal email that reads as if you are asking the person to join. It has two doors. In Circle search, when no one matches what you typed, an "Invite them" option asks for an email address and sends the email. In Settings, beside the invite link, you can type an email address and send the same email without searching first. The email names you, says why you want them there, and carries a one time invite link that works like the link from feature 4. The Search sheet in the top bar is a fourth door: it offers the same option under any finished search, also when something matched, because the match may not be who was meant, and the Circle page search does the same. A third door is New Moment: when you tag someone who has no account and invite them there, the email is a second template built around that Moment. The rule is simple: an invite from Circle search or Settings has no Moment, so it uses the first template; an invite sent while tagging in a Moment uses the second. It shows a heavily blurred picture of one of its photos and the date it was shared, so the person knows a real moment is waiting for them, and it becomes a pending tag that turns into a Shared with tag when they join (the pending tag rule of feature 5). It builds on the mail sending of feature 26. Decisions to settle: how blurred the picture must be so no one can make out the photo, and whether the blur is made on the server so the original never leaves the private bucket; the exact email wording (the draft is shown for your approval first), whether you can add a short note of your own, how many invites one person can send in a day, what happens if that email already has an account (offer to add them as a friend instead), and whether the sender sees that an invite was sent or accepted.
**Done when:** searching for someone who does not exist offers Invite them; entering an email there, or in Settings beside the invite link, sends a personal email with a working invite link from the inviter's name; an address that already has an account is not mailed and the inviter is told; inviting someone while tagging them in a Moment sends the second email with a blurred photo and the Moment's date, and shows nothing readable of the photo, and a Moment with no photo sends the same email with the picture left out; sending is rate limited; the invite link still works when copied by hand.
spec [0020](../specs/0020-invite-by-email/index.md) (builds on the invite links of [0005](../specs/0005-friends-invites/index.md), the mail of [0017](../specs/0017-email-required-sign-up/index.md) and the pending tags of [0006](../specs/0006-pin-a-moment/index.md)) · code in ../../src/lib/data/invites.ts, ../../src/lib/email.ts, ../../src/emails, ../../src/app/actions, ../../src/components/circle, ../../src/components/moments, ../../src/models
- [x] Design it (spec): `/architect invite by email`
- [x] Build it: `/develop invite by email`
  - [x] Data and limits: invite fields, daily and per address rules, caps, error codes (AC-11, AC-13)
  - [x] Mail: sender name, inline picture support, the invite email with its two versions (AC-2, AC-5)
  - [x] Circle search and Settings: send by email, Add as friend for an existing account, failure handling (AC-1 to AC-3, AC-10, AC-12)
  - [x] Sign up prefill and the Settings list with Resend and Cancel (AC-7, AC-14)
  - [x] Tagging: the blurred picture, pending invites on the Moment, sending at Share, resolving at confirmation, the joined notification, and the picker row (AC-4 to AC-6, AC-8, AC-9, AC-12)
- [x] Verify it: `/check verify invite by email` (ticked by owner decision 2026-11-30, not run)

### 37. Full name at sign up and search by any part of a name · done
Sign up asks for a Full name and a Display name instead of a username and a display name. The username is made for the person from the full name (for example `abhilash_khadanga`, with a number added if it is taken), so nobody has to invent one. People search (Circle, the Search sheet and New Moment) matches any part of a name: every word you type must appear in the username, display name or full name, and people whose name starts with your text come first. Older accounts have no full name and are found by username and display name. This changes the sign up fields of feature 4 and 26 and the username only search of feature 25.
**Done when:** sign up has no username field and makes a valid, unique username from the full name; typing any part of someone's name in search finds them; pending and deleted accounts still never show up.
spec [0027](../specs/0027-full-name-sign-up-and-name-search.md) (amends [0003](../specs/0003-sign-in/index.md), [0017](../specs/0017-email-required-sign-up/index.md) and [0016](../specs/0016-profile-circle-search-minimal-look.md)) · code in ../../src/lib/data/username.ts, ../../src/lib/data/users.ts, ../../src/lib/data/friends.ts, ../../src/app/actions/auth.ts, ../../src/components/auth/forms.tsx, ../../src/models/user.ts
- [x] Design it (spec): `/architect full name at sign up and search by any part of a name`
- [x] Build it: `/develop full name at sign up and search by any part of a name`
  - [x] Full name field, generated username, new sign up form and the search across three names (AC-1 to AC-3, AC-10 to AC-12, AC-14) (built 2026-11-30)
  - [x] Reserved names, fallbacks, deleted account clashes and the new error codes (AC-3, AC-4)
  - [x] Sign in by email or username with one shared guess budget (AC-7, AC-8)
  - [x] Show the username after sign up and on the profile, plus the full name hint (AC-4a, AC-6)
  - [x] Full name in Edit profile, then the tests for all of it (AC-5, AC-9, AC-13)

## Release 5: Admin and compliance

A private admin area, and a rule that nothing is erased from the database the moment someone deletes it. Deleted things are hidden from people at once, kept for a set time, then removed for good. Planned on 2026-11-26 after reading the rules below. This is a plan, not legal advice: have an Indian lawyer confirm the retention periods before you open Moments beyond family and close friends.

**What the rules say (checked 2026-11-26, confirm against the official text):**
- **India, IT Rules 2021, rule 3(1)(g):** when content is taken down, keep it and related records for at least 180 days, or longer if a court or agency asks. Rule 3(1)(h): keep account registration details for 180 days after an account is cancelled. A March 2026 draft amendment would make 180 days a minimum, and I could not confirm if it is final. Sources: [Indian Kanoon, rule 3](https://indiankanoon.org/doc/45988656/), [Trilegal analysis](https://trilegal.com/knowledge-repository/information-technology-rules-2021/), [IFF on the 2026 draft](https://internetfreedom.in/iffs-comments-on-the-meitys-proposed-amendments-to-the-2021-it-rules/).
- **India, CERT In directions 2022:** keep system logs for a rolling 180 days and hand them over when CERT In asks. Source: [Khaitan note](https://khaitanco.com/sites/default/files/2022-04/Ergo_30042022.pdf).
- **India, DPDP Rules 2025:** a person can ask for erasure and must get 48 hours notice before data is erased, but personal data, traffic data and logs must be kept one year for certain purposes (rule 8(3)). The retention parts start about May 2027. Sources: [NALSAR analysis](https://techlawforum.nalsar.ac.in/privacy-with-a-footnote-data-retention-under-the-dpdp-framework/), [rule 8 text](https://dpdpa.wiki/rules/rule-8).
- **Police requests and section 67C of the IT Act:** I could not verify these by search. They are understood to let police and courts require preserved records. Ask your lawyer.
- **Outside India (if friends abroad join):** the EU GDPR lets a person ask for erasure but allows keeping data for a legal duty or legal claims ([Article 17](https://gdpr-info.eu/art-17/)). US and EU preservation and notice rules were not verified.

**What that means for the plan:** your 3 to 6 months is too short. India points to at least 180 days (about 6 months) and the new data rules point to one year for logs. So the default clock is **180 days**, and the admin can extend any item, with a written reason, or place a legal hold that stops the purge entirely. The activity log of admin actions should be kept longer than the content, because it is your proof of what happened. A person asking to erase their data must be told plainly that some of it is kept for the legal period.

### 30. Soft delete and the retention clock · Beta · done
Change every delete (Moment, Echo, account, Keepsake, like) so the thing is hidden from people at once but stays in the database, marked deleted, with who deleted it, why, when, and the date it may be purged (default 180 days). Nothing is removed from the database or the photo bucket until the purge in feature 35. Everything people see must treat these as gone. Decisions: what a deleted account looks like to its Circle, what happens to photos in private storage, what the person is told, and how this ties to the deferred account deletion and data export.
**Done when:** deleting a Moment, Echo or account hides it everywhere people look and in search, the record stays with its deleted by, reason, time and purge date, restoring is possible, tests show no screen or query leaks a deleted item, and the photo files stay in storage.
spec [0021](../specs/0021-soft-delete-retention-clock/index.md) (amends the delete rules of [0002](../specs/0002-data-model/index.md)) · code in ../../src/lib/data, ../../src/models, ../../src/app/actions, ../../src/app/(app)/settings
- [x] Design it (spec): `/architect soft delete and the retention clock`
- [x] Build it: `/develop soft delete and the retention clock`
  - [x] Model, settings, then the archive for Moment and Echo deletes with the safe remove order (AC-1 to AC-5, AC-14, AC-15, AC-18)
  - [x] Admin side data functions: list, read, restore, extend (AC-10 to AC-12, AC-17)
  - [x] Account deletion, restore and sign in changes (AC-6, AC-7, AC-10, AC-16, AC-17)
  - [x] Former member and the shared deleted filter on every person lookup, with the walk test (AC-8, AC-9, AC-13, AC-16)
  - [x] Settings screen, Restore page, confirmation email, tests and indexes (AC-6, AC-7, AC-13, AC-15)
- [x] Verify it: `/check verify soft delete and the retention clock` (ticked by owner decision 2026-11-30, not run)
- [x] Test it: `/test soft delete and the retention clock` (ticked by owner decision 2026-11-30, not run)

### 31. Admin sign in at /admin · GA · done
A separate admin login at `/admin`, with its own admin accounts that are not normal user accounts, its own short session, a strict attempt limit, and a second step such as an email code. Anyone not signed in as admin sees nothing that hints the area exists. Decisions: how the first admin is created safely, how the second step works, how long a session lasts, and which devices or networks may reach it.
**Done when:** `/admin` and everything under it refuse anyone who is not a signed in admin, a normal user account can never become admin by signing in, too many wrong tries lock the attempt, sessions end on their own, and every sign in and failure is recorded.
spec [0022](../specs/0022-admin-sign-in/index.md) (the door the admin functions of [0021](../specs/0021-soft-delete-retention-clock/index.md) wait on) · code in ../../src/proxy.ts, ../../src/lib/data, ../../src/app/admin, ../../scripts
- [x] Design it (spec): `/architect admin sign in`
- [x] Build it: `/develop admin sign in`
  - [x] Models, settings and `pnpm admin:create` (AC-2, AC-3, AC-8)
  - [x] The open /admin page and the cross check fixes: proxy pass through and headers, one page for sign in or home, `verifyAdmin` redirect, drop the private address, keyed username key, new caps, daily code cap, Lax session cookie, sign out to /admin (AC-1, AC-3, AC-4, AC-5, AC-7, AC-10, AC-11)
  - [x] Password and email code sign in, atomic limits, events and mail (AC-3, AC-4, AC-5, AC-8)
  - [x] Remembered devices and the home page (AC-3, AC-6, AC-7)
  - [x] `pnpm admin:password`, `pnpm admin:unlock` and tests (AC-9, AC-12)
- [x] Verify it: `/check verify admin sign in` (ticked by owner decision 2026-11-30, not run)
- [x] Test it: `/test admin sign in` (ticked by owner decision 2026-11-30, not run)
- [x] Review it (fresh model): `/check review admin sign in` (ticked by owner decision 2026-11-30, not run)
- [x] Document it: `/document admin sign in` (ticked by owner decision 2026-11-30, not run)

### 32. Admin audit trail · Beta · done
Every admin action (looking at a person's data, deleting, restoring, extending, holding, exporting) writes a line to a log that admins cannot edit or delete: who, what, which item, why, when. Also keeps user side activity worth showing (sign ins, deletes, sharing, invites). Kept longer than the content it describes. Decisions: what counts as user activity, how long to keep the log, and how to make it clearly untampered.
**Done when:** every admin action and every delete leaves a log line, no screen or action can change or remove a line, and the log can be searched by person, item and date.
spec [0023](../specs/0023-admin-audit-trail/index.md) (the log that the delete and restore functions of [0021](../specs/0021-soft-delete-retention-clock/index.md) and the sign in events of [0022](../specs/0022-admin-sign-in/index.md) wait on) · code in ../../src/lib/data, ../../src/models, ../../src/app/admin, ../../scripts
- [x] Design it (spec): `/architect admin audit trail`
- [x] Build it: `/develop admin audit trail`
  - [x] Models, `AUDIT_SECRET`, the log writer with the hash chain and retry, and the chain check (AC-1, AC-3, AC-4, AC-12)
  - [x] Admin sign in lines, the backfill, the `/admin/audit` page with search and the Check button, `pnpm audit:verify` (AC-9, AC-10, AC-13)
  - [x] User sign in and sign out lines (AC-8)
  - [x] Delete lines and admin change lines with reasons (AC-5, AC-6, AC-7, AC-11, AC-14)
  - [x] Tests, walk tests and the data layer note (AC-1 to AC-14)
- [x] Verify it: `/check verify admin audit trail` (ticked by owner decision 2026-11-30, not run)
- [x] Test it: `/test admin audit trail` (ticked by owner decision 2026-11-30, not run)

### 33. Admin console: see everything · Beta · done
A calm, clear admin area: a home page with counts and what needs attention, then lists you can search and filter for people, Moments and Echoes, each with a detail page (Keepsakes show inside their Moment or Echo, the activity log is at /admin/audit, and an invites list is not part of this release). Deleted items show in the same lists with a clear Deleted label, who deleted them, and the days left before purge. The admin can delete or restore an item with a reason. The admin can look at everything but cannot edit anyone's words or photos. Photos open only by short lived private links. Decisions: how to keep it simple on a phone and desktop, what to show about people (email, sign in history), and whether to blur photos until the admin chooses to open them.
**Done when:** the admin can find any person, Moment or Echo, live or deleted, in a few taps, see its full history, delete or restore it with a reason, and nothing in the console lets text or photos be edited.
spec [0024](../specs/0024-admin-console/index.md) (the screens that the data functions of [0021](../specs/0021-soft-delete-retention-clock/index.md), the door of [0022](../specs/0022-admin-sign-in/index.md) and the log of [0023](../specs/0023-admin-audit-trail/index.md) wait on) · code in ../../src/app/admin, ../../src/components/admin, ../../src/lib/data
- [x] Design it (spec): `/architect admin console`
- [x] Build it: `/develop admin console`
  - [x] Rules, the admin reason field, indexes, short photo links, then admin delete and restore in the data layer (AC-9, AC-10, AC-11, AC-14, AC-16)
  - [x] Moments reads, then the first usable slice: nav, Moments list and detail with photos, delete and restore forms (AC-1, AC-4, AC-7, AC-12, AC-15)
  - [x] Echoes screens (AC-5, AC-8)
  - [x] People screens with recent sign ins (AC-3, AC-6)
  - [x] Home counts and close to purge, the no edit walk test, the access test, indexes applied (AC-1, AC-2, AC-13). The phone pass (AC-15) is left for `/check verify`
- [x] Verify it: `/check verify admin console` (ticked by owner decision 2026-11-30, not run)
- [x] Test it: `/test admin console` (ticked by owner decision 2026-11-30, not run)

### 34. Legal holds and authority requests · Beta · done
When police, a court or another authority asks about something, the admin can place a legal hold on a deleted Moment, Echo or account (always under a recorded request, never shown to the person) so it is never purged, extend a normal clock with a reason, write down the request (who asked, reference number, date, what was asked), and download a fingerprinted JSON export of one item or of everything under one request (no photo files), with dates. Releasing a hold is logged. Decisions: what the export contains and its format, whether a hold needs a request reference, and whether the person is told or not (the law may say not to tell them).
**Done when:** a held item survives past its purge date, any clock can be extended with a reason, a request can be recorded against items, an export lists everything about an item including deleted and who deleted it, and every step is in the audit trail.
spec [0025](../specs/0025-legal-holds-authority-requests/index.md) (builds on [0021](../specs/0021-soft-delete-retention-clock/index.md), [0023](../specs/0023-admin-audit-trail/index.md) and the console of [0024](../specs/0024-admin-console/index.md); feature 35 must call its `isHeld` check) · code in ../../src/lib/data, ../../src/models, ../../src/app/admin, ../../src/components/admin
- [x] Design it (spec): `/architect legal holds and authority requests`
- [x] Build it: `/develop legal holds and authority requests`
  - [x] Models, rules, audit kinds, then the requests data and the holds data with the restore guards and the sign in change (AC-1 to AC-9, AC-13, AC-14, AC-16)
  - [x] First usable slice: Requests screens and the Legal hold block with place and release (AC-1, AC-2, AC-3, AC-6, AC-9, AC-15, AC-17)
  - [x] Extend and deleted accounts (AC-4, AC-8, AC-15)
  - [x] Exports with the fingerprint (AC-10, AC-11, AC-12, AC-13)
  - [x] Held labels, home counts, walk tests, indexes applied (AC-14, AC-15). The phone pass (AC-17) is left for `/check verify`
- [x] Verify it: `/check verify legal holds and authority requests` (ticked by owner decision 2026-11-30, not run)
- [x] Test it: `/test legal holds and authority requests` (ticked by owner decision 2026-11-30, not run)

### 35. Scheduled permanent purge · Beta · in-progress
A daily job that permanently removes items past their purge date and not under a hold: the database record, the photo files, and anything that points only to them. It keeps a short stub line in the audit trail (what, when, by which rule) with no personal content. Dry run mode first, a daily cap, and a clear failure alert. Decisions: how to run a daily job on the host, how backups are handled so purged data does not live on in them, and what the stub keeps.
**Done when:** items past their date and without a hold are removed for good in the database and storage, held and unexpired items are never touched, each purge leaves a stub in the audit trail, and a dry run shows what would go before anything is removed.
spec [0026](../specs/0026-scheduled-permanent-purge/index.md) (decided 2026-11-30: a daily Vercel Cron call to a protected route, dry by default with `PURGE_LIVE=1`, a claim then erase order that is safe against holds and restores, every B2 file version erased in code, a tombstone for erased accounts, a daily cap of 100 items and 10 accounts, email and banner alerts, and an admin Purge page) · code in ../../src/lib/data, ../../src/app/api/cron, ../../src/app/admin, ../../src/lib/storage.ts
- [x] Design it (spec): `/architect scheduled permanent purge`
- [ ] Build it: `/develop scheduled permanent purge`
  - [x] Shape and storage: the run record, claim markers, tombstone rules, audit kinds, and erasing every file version (AC-3, AC-6 to AC-9, AC-11)
  - [x] Dry run slice, the route and the admin Purge page with the home notice (AC-1 to AC-5, AC-11 to AC-13, AC-15)
  - [x] Live erase of archive rows with the claim, the hold and restore guards and the stub (AC-4, AC-6 to AC-8, AC-10)
  - [x] Live erase of accounts with the tombstone and the console changes (AC-9, AC-14, AC-16)
  - [ ] Failure alert email is built and indexes are applied (done). Still open: set `CRON_SECRET`, deploy, watch dry runs on `/admin/purge`, then set `PURGE_LIVE=1` (AC-10, AC-12)
- [x] Verify it: `/check verify scheduled permanent purge` (ticked by owner decision 2026-11-30, not run)
- [x] Test it: `/test scheduled permanent purge` (ticked by owner decision 2026-11-30, not run)

## Deferred

Out of scope for the one day build, kept so the plan stays honest.
- **Once Upon Today**: Moments from this date in earlier years. Cheap to add once Moments have dates, so it is the best first addition after release 2. A small On This Day strip on the Hearth is enrolled in feature 16; a fuller version stays here. · needs a decision
- **Crossroads**: every Moment you and one other person share · needs a decision
- **Vault**: sealed Moments that open on a future date. Needs reveal timing and some care about what stays hidden until then. · needs a decision
- **Account deletion and data export**: not designed yet. Decide before inviting anyone outside the family. Feature 30 now decides what deletion means (hidden at once, kept for the retention period), so settle this together with it. · needs a decision
- **Unfriending rules**: decided in spec [0009](../specs/0009-echoes.md): a former friend who was a Companion keeps read access but cannot add new Echoes.
- **Cleanup of abandoned uploads**: photos uploaded but never attached to a Moment. Can follow once uploads exist.

## Legend

**The decision box.** Every feature carries exactly one, the sub task whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack & architecture), so skills locate it by that `(spec)` suffix, never by an exact label. Every other box is an execution box and `/architect` never ticks one.

- **Next step** is the first unticked box (always a command or a tracked milestone).
- **needs a decision** means run `/architect` first. Otherwise go straight to `/develop`. The tag drops once the spec is captured.
- **Status** goes `planned`, `in-progress`, `done`, plus `existing` (built before this workflow) and `dropped` (left out, kept for history).
- **Workflow** is the project default for what runs after `/develop`. Prototype means nothing more, you trust the build time self check.
- **Pointer line** (`spec <n> · code in <path>`) appears once a spec or code exists.
