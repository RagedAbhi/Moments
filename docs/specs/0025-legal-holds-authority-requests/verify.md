# Verify: Legal holds and authority requests · spec 0025 · updated 2026-11-26
_Steps ticked by owner decision 2026-11-30. They were not run. Untick a step to run it with `/check verify`._
_Steps derived from spec 0025 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [x] Sign in as admin, open `/admin/requests/new`, fill all four fields, save → you land on the new request page, status Open → AC-1
- [x] Record a request with tomorrow's date, an empty reference, a 1001 character summary → a short notice each time, nothing saved → AC-1, AC-16
- [x] On a request page add a note → it shows with your name and the time; the Audit log has one `request.noted` line with no note text → AC-2, AC-13
- [x] Delete a Moment as its author, then on `/admin/requests/<id>` choose Moment, paste the Moment id (not the archive id), add a reason, Place hold → the hold shows Active; the Moment page shows a Legal hold block and a Held label → AC-3, AC-15
- [x] Place the same hold again, then press the button twice quickly → "already done" notice, one hold → AC-3, AC-16
- [x] On the held Moment page try Restore → refused with "Under legal hold. Release it first."; the audit log gets no `item.restored` line → AC-7
- [x] `/admin/moments?status=deleted` → the held row shows a Held label; the home page shows Open requests and Under legal hold counts → AC-15
- [x] Release the hold with a reason → it shows Released with who, when, why; the Moment's purge date is at least 30 days away with a "Hold released" entry → AC-6
- [x] Try Close request while a hold is active → "Release every active hold" notice; release, then Close with a note → request is Closed, only notes allowed, no Place hold form → AC-9
- [x] Delete a person's account, then hold it by username under an open request → the person page shows the block; the User date and every row of the deletion are at least 30 days out → AC-4
- [x] As that person sign in with the right password inside the 14 days → same plain refusal as a wrong password, no Restore offered; open the old restore link → the "gone" message → AC-7, AC-14
- [x] Admin tries Restore on the held account → refused, no `account.restored` line → AC-7
- [x] On a deleted Moment use Extend with a day 100 days out, then with yesterday, then with a day 6 years out → first works with one `retention.extended` line, the others give a date notice → AC-8, AC-16
- [x] Extend a deleted account → the account and every archive row move; a second extend to the same day is refused → AC-8
- [x] Press Export on a deleted Moment → a file `moments-export-moment-<id>-<date>.json` downloads, the page shows its SHA 256 and byte count → AC-10, AC-12
- [x] Compute the SHA 256 of the downloaded file yourself (`certutil -hashfile <file> SHA256`) → it equals the one on the page and the `export.made` audit line detail → AC-12
- [x] Export a request → file has the request, every hold, each held item (a purged one with `missing: true`), and no notes → AC-11
- [x] Open the requests pages at 360 px wide → rows stack, no sideways scroll, every control has a label and works by keyboard → AC-17

## Value sourcing checks
- [x] Place a hold on an item whose purge date is already past → the date becomes now plus 30 days (server clock) → source: `placeHold` clock
- [x] Release a hold on an item whose date is 400 days out → date is unchanged (never earlier) → source: `max(purgeAfter, now + 30 days)`
- [x] Extend with a day exactly 5 years out, then one day more → the first works, the second is refused → source: `EXTEND_MAX_YEARS`
- [x] Extend with today's date → refused (must be later by day, 00:00 UTC) → source: typed day compared with current date
- [x] Hold an Echo that was deleted together with its Moment, by its Echo id → "not there, or cannot be held"; hold the Moment instead → source: active `DeletedItem` by kind and `sourceId`
- [x] Hold a live (not deleted) person by username → refused → source: `User.deletedAt`, `deletedBatchId`
- [x] Search requests with `%` or `(` in the box → no error, treated as plain text → source: escaped regex, cut at 64 characters

## Commands
- [x] `pnpm vitest run src/lib/data/legal-holds.test.ts` → all tests pass → AC-1 to AC-16
- [x] `pnpm typecheck` and `pnpm build` → both pass; `/admin/requests`, `/admin/requests/[id]`, `/admin/requests/new` are listed → AC-15
- [x] `pnpm db:indexes` → lists `authorityrequests` and `legalholds` with their indexes → data model

## Acceptance-criteria coverage
- AC-1 … covered by the first two UI steps and the requests test · AC-2 … note step · AC-3 … place and double place steps · AC-4 … account hold step · AC-5 … Held label step and the two request test · AC-6 … release step · AC-7 … restore refusal steps and sign in step · AC-8 … extend steps · AC-9 … close step · AC-10 … Moment export step · AC-11 … request export step · AC-12 … fingerprint step · AC-13 … note and audit log steps, walk test · AC-14 … held versus expired test, walk test · AC-15 … list, counts and block steps · AC-16 … double press and bad input steps · AC-17 … 360 px step
