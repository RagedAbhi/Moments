# Verify: Admin console · spec 0024 · updated 2026-11-26
_Steps ticked by owner decision 2026-11-30. They were not run. Untick a step to run it with `/check verify`._
_Steps derived from spec 0024 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Set up first: `pnpm admin:create`, then `pnpm dev`. Make two ordinary accounts that are friends, one Moment with two photos shared between them, and one Echo from each person. Never run `pnpm build` while `pnpm dev` is running.

## UI / manual
- [x] Open `/admin/moments`, `/admin/echoes`, `/admin/people`, `/admin/people/<id>` and `/admin/moments/<id>` in a private window with no admin session → each shows the sign in page or the normal not found page, never console content → AC-1
- [x] Sign in as an ordinary user, then open `/admin/people` → no console content → AC-1
- [x] Sign in as admin and open `/admin` → counts for people, deleted people, Moments, Echoes, open invites and deleted and held; "Close to purge" lists only items due within 30 days, and a deleted account shows once → AC-2
- [x] On `/admin/people` search by part of a username, a display name and an email; switch the filter to Live and Deleted → rows match, a pending sign up never appears, a deleted person shows Deleted and days left, Load more pages 25 at a time → AC-3
- [x] On `/admin/moments` filter by author, by from and to date, by Live and Deleted, and by exact id → live and deleted rows share one list, a deleted row shows who deleted it, the reason and days left → AC-4
- [x] On `/admin/echoes` repeat the same filters → rows show the first 60 characters, the author and a link to the Moment; an Echo deleted with its Moment is not a row → AC-5
- [x] Open a person → email, joined, last seen, counts, ten sign in lines with time and result only, links to their Moments, Echoes and audit log; no hash, token, address or device → AC-6
- [x] Open a live Moment → all fields, Companions, Echoes, photos and history show; the audit log has no `admin.viewed` line for it → AC-7
- [x] Delete that Moment, then open it again → a Deleted banner shows, the page still shows Echoes and photos from the archive, and exactly one `admin.viewed` line was written → AC-7, AC-12
- [x] Open a live and a deleted Echo; open an Echo that was deleted together with its Moment → details show, and the last one lands on the Moment page → AC-8
- [x] Right click a photo on a detail page → the address is a signed link with a 15 minute expiry; wait past 15 minutes and reload the link → it is refused; the audit log has no line per photo → AC-9
- [x] Delete a live Moment with a type and a note → it is gone from the Hearth, Journal and Search of both people at once, nobody is notified, and the audit log shows one `content.deleted` line with the admin, the note as reason and `type=` in its detail → AC-10
- [x] Try Delete with an empty note, and with no type → refused with a plain message, the Moment stays live → AC-10
- [x] Press Restore on a deleted item with a note → it is back for both people and the log has one `item.restored` line with the reason; try an empty note → refused → AC-11
- [x] Delete a person's account, then try to restore one of their Moments from the console → refused in plain words, nothing changes → AC-11
- [x] On a deleted item's page check the banner → who deleted it, reason, type, note, when, purge date and days left, and any extensions → AC-12
- [x] Look through every console page and form → nothing lets you change a title, story, date, place, Echo text, photo or profile → AC-13
- [x] Open a detail page in two tabs, delete in one, then press Delete in the other → "Already deleted", one archive row; do the same with Restore → "Already restored" → AC-14
- [x] At 360 px width open every console page → no sideways scroll, rows stack, controls have labels, Tab reaches every control and the forms work with the keyboard; at 1024 px the rows line up as columns → AC-15
- [x] Type a bad id, a bad date such as `26-11-2026`, a made up cursor and a 300 character search → a short notice and no error page; an id that matches nothing → the normal not found page → AC-16

## Value sourcing (one step per row of the spec table)
- [x] Home counts → compare each number with the database (`countDocuments` with the filters in AC-2) → AC-2
- [x] Close to purge → set one item's `purgeAfter` to 5 days ahead and one to 40 days ahead → only the first appears, with "5 days left" → AC-2
- [x] Days left → set `purgeAfter` to exactly now plus 36 hours → shows 2 (rounded up, never below 0) → AC-4, AC-12
- [x] Who deleted it → delete once as a person, once as admin, once by deleting an account → names show a person, `admin <username>` and "the system" or the person, never a raw id → AC-4, AC-12
- [x] Author name → delete the author's account → their items show "Former member" with the username → AC-4, AC-7
- [x] Circle size → compare with the person's own Circle count → AC-6
- [x] Recent sign ins → sign in right and wrong as an ordinary user → two lines, newest first, time and result only → AC-6
- [x] Moment detail from the archive → compare Echoes, photos and Companions with what existed before the delete → AC-7
- [x] Item history → the lines match the audit log filtered by the item id → AC-7, AC-8
- [x] Photo links → thumbnail and full size both open while fresh → AC-9
- [x] Delete reason and note → the archive row, the audit line and the banner all show the same type and note → AC-10, AC-12
- [x] Admin identity → send a delete request with a forged admin id in the form → ignored, the line names the signed in admin → AC-1, AC-10
- [x] Purge date after an admin delete → equals deleted time plus 180 days → AC-10

## Commands
- [x] `pnpm vitest run src/lib/data/admin-console.test.ts` → 26 tests pass → AC-1 to AC-16
- [x] `pnpm typecheck` → clean → all
- [x] `pnpm db:indexes` → builds `Moment`, `Echo`, `User` and `DeletedItem` list indexes (run it once against your database; not run during the build) → AC-4, AC-5, AC-16
- [x] `pnpm build` with no dev server running → passes and lists `/admin/moments`, `/admin/echoes`, `/admin/people` → AC-15

## Acceptance-criteria coverage
- AC-1 … access steps and the access walk test · AC-2 … home and Close to purge steps · AC-3 … People list · AC-4 … Moments list · AC-5 … Echoes list · AC-6 … person detail and sign ins · AC-7 … Moment detail · AC-8 … Echo detail · AC-9 … photo link steps · AC-10 … delete steps · AC-11 … restore steps · AC-12 … banner steps · AC-13 … no edit walk test and the look through · AC-14 … double press steps · AC-15 … width and keyboard steps · AC-16 … bad input steps
