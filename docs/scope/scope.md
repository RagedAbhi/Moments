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
| Tagged people | **Companions** | The people who were there |
| Someone adds their side | **Echo** | A Companion's own photos, words, and forgotten details added to the same Moment |
| Memory wall / feed | **The Hearth** | Where the family gathers to see the latest Moments |
| Personal timeline | **Lifeline** | One person's Moments in order of when they happened |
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
| 5 | New Moment | Release 1 | in-progress |
| 6 | The Hearth | Release 1 | done |
| 7 | Install on your phone | Release 1 | in-progress |
| 12 | Free photo storage | Release 1 | done |
| 8 | Echoes | Release 2 | in-progress |
| 14 | Social feed: likes and quick Echoes | Release 2 | in-progress |
| 13 | Echo photos | Release 2 | planned |
| 11 | Notifications | Release 2 | in-progress |
| 9 | Lifeline | Release 2 | planned |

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

### 5. New Moment · in-progress
Share a Moment like posting a photo: pick photos (or none), then one screen with a title, a caption, a date that starts as today, a place, and who was there. People are found by typing a name or exact username; a person who is not yet a friend can be sent a request and tagged, and they join when they accept. Photos are shrunk and uploaded straight to private storage with reorder and remove (no per photo captions, no video). A Moment is private to its Companions. Includes the Moment's own page with a photo viewer and author delete.
**Done when:** a person can share a Moment with a typed title and a date that starts as today (caption, place and photos optional), tag friends by searching, tag a not yet friend as pending so they join on accept, see it afterwards, and nobody else can; large uploads show progress and failures show a clear message.
spec [0006](../specs/0006-pin-a-moment/index.md) · code in ../../src/app/(app)/new, ../../src/app/(app)/moments, ../../src/app/actions/moments.ts, ../../src/app/api/uploads, ../../src/lib/data/tags.ts
- [x] Design it (spec): `/architect new moment` (spec 0006 rewritten from the first form version)
- [ ] Build it: `/develop new moment`
  - [x] Rename to New Moment, pending tag data and rules, and the save action (built, tested, indexes applied) (AC-1, AC-4, AC-10 to AC-12, AC-17, AC-18, AC-24)
  - [x] People search: friends filter, exact username lookup, send request, pending chips (AC-7 to AC-9)
  - [x] Two step composer: photos, preview and strip, title, caption, place, date row (AC-2 to AC-6, AC-13 to AC-15)
  - [x] Moment page waiting line, Circle "also tagged you", remove the old Pin code (AC-12, AC-20, AC-21)
  - [x] Reorder photos by dragging, with a keyboard way, replacing the Move buttons (AC-25)
  - [ ] Leave guard, tests, checks at 360, 768 and 1280 wide (AC-16, AC-19, AC-22, AC-23)
  - Already built from the first version and kept: reservation token, sign route, browser shrinking and upload queue, Moment page, photo viewer, author delete.

### 6. The Hearth · done
The home screen: the newest Moments you were part of, with Keepsakes, who was there, and when it happened.
**Done when:** Moments you are a Companion in appear on the Hearth newest pinned first, 20 at a time, each opens to its full Moment, and an empty Hearth invites you to pin the first one.
spec [0002](../specs/0002-data-model/index.md) (AC-8) and [0004](../specs/0004-look-and-feel/index.md) (`MomentCard`) · code in ../../src/app/(app)/page.tsx, ../../src/app/actions/hearth.ts, ../../src/components/moments/hearth-list.tsx, ../../src/lib/hearth.ts
- [x] Build it: `/develop the hearth`

### 7. Install on your phone · in-progress
Make Moments installable on an iPhone home screen and on desktop so it opens like a real app.
**Done when:** it can be added to the iPhone home screen, opens full screen with its own icon and name, and works on desktop browsers too.
spec [0008](../specs/0008-install-on-your-phone.md) · code in ../../src/app/manifest.ts, ../../src/components/install, ../../src/lib/app-info.ts, ../../scripts/make-icons.ts
- [x] Design it (spec): `/architect install on your phone`
- [ ] Build it: `/develop install on your phone`
  - [x] Manifest, icons, iOS tags and the proxy test: the app becomes installable (AC-1, AC-2, AC-3, AC-8)
  - [x] Installed app polish: safe area strip, dialog padding, desktop title bar color (AC-4, AC-7)
  - [x] Install help: provider, Settings card, Hearth banner (AC-5, AC-6, AC-10)
  - [ ] Checks on a real iPhone and desktop Chrome at 360, 768 and 1280 wide (automated tests are written and pass; AC-9 is covered by test)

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

### 8. Echoes · in-progress
A Companion opens a Moment they were tagged in and adds their own Echo: photos, words, and details others forgot. They can mention friends, who then get to see that Moment. This build is words and mentions; photos on Echoes are feature 13.
**Done when:** a tagged Companion can add an Echo with text and optional Keepsakes to a Moment, it shows with their name, only Companions can add one, and a mentioned friend can read the Moment.
spec [0009](../specs/0009-echoes.md) · code in ../../src/app/actions/echoes.ts, ../../src/components/echoes, ../../src/lib/data/echoes.ts, ../../src/app/(app)/moments, ../../src/app/(app)/page.tsx
- [x] Design it (spec): `/architect echoes`
- [ ] Build it: `/develop echoes`
  - [x] Data rules and removal: who may add, the 100 Echo cap, the rate limit, Moment author removal, repeat share lookup, mention checks (AC-3, AC-4, AC-7, AC-10, AC-12 to AC-14)
  - [x] Add and delete actions, then the Echoes section and box on the Moment page (AC-1, AC-2, AC-4, AC-8, AC-10, AC-12)
  - [x] Mentions: the picker, the notice line and the Hearth "You were mentioned in" section (AC-5, AC-6, AC-9)
  - [ ] Manual checks at 360, 768 and 1280 wide and a keyboard pass (leave guard, signed out banner and automated tests are done) (AC-11, AC-15 to AC-17)

### 13. Echo photos · planned · from spec 0009
Let a Companion add up to 5 photos to an Echo, with the same shrinking and direct upload as New Moment, and open them in the viewer. The data layer already stores Echo Keepsakes and enforces their key shape.
**Done when:** a Companion can add photos to an Echo, they upload with progress and clear failures, show on the Echo, open in the viewer, and are removed with the Echo.
- [ ] Design it (spec): `/architect echo photos`

### 14. Social feed: likes and quick Echoes · in-progress
Make the Hearth feel like a feed people already know how to use. Navigation stays on top (a top bar on desktop, a top bar plus bottom tabs on phones). Each Moment is one post in a single column: author header, photo carousel, a heart and an Echo button right under the photo, "Liked by", the caption, and the latest two Echoes with a one line field to add an Echo without leaving the feed. Double tap the photo to like. The Moment page becomes the same post followed by the full Echo thread and a sticky "Add an Echo" bar, where typing "@" picks a mention. Likes are new: one per person per Moment, limited to the people who can already add Echoes (tagged friends of the author). Others' likes and Echoes show on refresh, not live. Undoes the sidebar layout tried earlier and keeps the single column width and the small motion helpers.
**Done when:** a tagged friend can like and unlike a Moment from the feed and from its page (also by double tap), add an Echo from the feed in one step, and see the counts and the latest two Echoes under each post; nobody else can like or add; navigation is on top at every width.
spec [0010](../specs/0010-social-feed-likes.md) · code in ../../src/app/(app)/page.tsx, ../../src/app/(app)/moments, ../../src/app/actions, ../../src/components/shell, ../../src/components/echoes, ../../src/components/post, ../../src/lib/data, ../../src/lib/hearth.ts
- [x] Design it (spec): `/architect social feed: likes and quick Echoes`
- [ ] Build it: `/develop social feed`
  - [x] Data and actions: likes on the Moment, the like rule and limit, feed post data, the like, prepare and feed actions (AC-5, AC-6, AC-10, AC-13, AC-15, AC-19)
  - [x] Post and feed: the post, carousel, counts, latest Echoes, infinite scroll and the mentioned section (AC-2, AC-3, AC-4, AC-9, AC-11, AC-17)
  - [x] Likes in the UI: heart, double tap, "Liked by" and its dialog, former friend line (AC-6, AC-7, AC-8, AC-12, AC-18)
  - [x] Echo field and Moment page: the shared composer with "@" mentions, the post plus thread and sticky bar (AC-12 to AC-16)
  - [ ] Top bar, tests, checks at 360, 768 and 1280 wide and a keyboard pass (AC-1, AC-20)

### 11. Notifications · in-progress
An in app inbox that tells you when something involves you: a friend request, an accepted request, a tag, a mention, a new Echo on a Moment you are in, or a like on your Moment.
**Done when:** each of those events puts one notification in the right person's inbox, it can be marked read by tapping it or all at once, the bell in the nav shows the unread count, and it only shows a Moment title if you can still read that Moment.
spec [0011](../specs/0011-notifications-inbox.md) · code in ../../src/app/(app)/notifications, ../../src/components/notifications, ../../src/lib/data/notifications.ts, ../../src/lib/data/notify.ts, ../../src/components/shell
- [x] Design it (spec): `/architect notifications`
- [ ] Build it: `/develop notifications`
  - [x] Data: like notification, once per liker, mark all read, friend request clearing (AC-8, AC-9, AC-13, AC-15)
  - [x] Bell badge and nav (AC-1, AC-2, AC-10)
  - [x] Inbox page: rows, targets, tap to read (AC-3 to AC-6, AC-12)
  - [x] Load more, Mark all read, empty and error states (AC-3, AC-7, AC-11)
  - [ ] Manual checks at 360, 768 and 1280 wide and a keyboard pass (automated tests are done) (AC-1, AC-2, AC-12, AC-14)

### 9. Lifeline
One person's Moments in the order they happened, grouped by year, so you can scroll through a life. For yourself it shows all your Moments; for a friend, only the Moments you both were part of.
**Done when:** opening a person shows the Moments you share with them (all of yours for yourself), oldest to newest by event date, grouped by year; a Moment dated only by year sorts to the start of that year.
- [ ] Build it: `/develop lifeline`

## Deferred

Out of scope for the one day build, kept so the plan stays honest.
- **Once Upon Today**: Moments from this date in earlier years. Cheap to add once Moments have dates, so it is the best first addition after release 2. · needs a decision
- **Crossroads**: every Moment you and one other person share · needs a decision
- **Vault**: sealed Moments that open on a future date. Needs reveal timing and some care about what stays hidden until then. · needs a decision
- **Account deletion and data export**: not designed yet. Decide before inviting anyone outside the family. · needs a decision
- **Unfriending rules**: decided in spec [0009](../specs/0009-echoes.md): a former friend who was a Companion keeps read access but cannot add new Echoes.
- **Cleanup of abandoned uploads**: photos uploaded but never attached to a Moment. Can follow once uploads exist.

## Legend

**The decision box.** Every feature carries exactly one, the sub task whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack & architecture), so skills locate it by that `(spec)` suffix, never by an exact label. Every other box is an execution box and `/architect` never ticks one.

- **Next step** is the first unticked box (always a command or a tracked milestone).
- **needs a decision** means run `/architect` first. Otherwise go straight to `/develop`. The tag drops once the spec is captured.
- **Status** goes `planned`, `in-progress`, `done`, plus `existing` (built before this workflow) and `dropped` (left out, kept for history).
- **Workflow** is the project default for what runs after `/develop`. Prototype means nothing more, you trust the build time self check.
- **Pointer line** (`spec <n> · code in <path>`) appears once a spec or code exists.
