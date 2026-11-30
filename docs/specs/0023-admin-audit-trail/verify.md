# Verify: admin audit trail · spec 0023 · updated 2026-11-26
_Steps ticked by owner decision 2026-11-30. They were not run. Untick a step to run it with `/check verify`._
_Steps derived from spec 0023 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

Before you start: `AUDIT_SECRET` (32 or more characters) is set in `.env.local`, `pnpm db:indexes` has run, and `pnpm dev` is running (not `pnpm build`).

## UI / manual
- [x] Open `/admin` signed out, sign in as the admin, then open `/admin/audit` → the page shows the head (line number and hash) and the newest lines first, with your admin sign in lines (`admin.password_ok`, `admin.sign_in`) at the top → AC-9, AC-10
- [x] Open `/admin/audit` signed out → you are sent to `/admin` and see the sign in form → AC-10
- [x] Press "Check the chain" → a green note says the chain is intact with a line count and the head; a new `audit.checked` line `ok head=N hash=...` appears at the top after refresh → AC-4, AC-13
- [x] Sign in as a normal user, wrong password once, right password, then sign out → lines `user.sign_in_failed`, `user.sign_in`, `user.sign_out` show for that username, with address and browser, and the person filter by username finds them → AC-8, AC-10
- [x] Try a sign in with an unknown username → no new line appears → AC-8
- [x] As a normal user, delete a Moment that has an Echo and a photo → a `content.deleted` line appears with target the Moment id, people involved, and detail `reason=author_delete keepsakes=1 echoes=1`; no title or Echo text is in the line → AC-5, AC-11
- [x] Delete one Echo → a `content.deleted` line with target kind `echo` → AC-5
- [x] Delete a test account with its password → one `account.deleted` line with `moments=N friendships=N`, and no `content.deleted` lines for its Moments → AC-5
- [x] Search by person (a deleted account's username too), by item id, by kind `admin.*`, and by a date range → each shows only matching lines; a bad username, a bad id or a bad date shows a short message → AC-10
- [x] With more than 50 lines, the page shows 50 and a "Next" link that shows the older ones → AC-10
- [x] Times show as `YYYY-MM-DD HH:mm UTC`, newest first by number → AC-10
- [x] Unset `AUDIT_SECRET` in `.env.local`, restart `pnpm dev`, try to delete a Moment → you see "Something went wrong, nothing was changed. Please try again." and the Moment is still there; then restore the secret → AC-5

## Commands
- [x] `pnpm audit:backfill` → says how many admin events were copied; run it again → copies 0 → AC-9
- [x] `pnpm audit:verify` → prints "Intact" with the line count and head, writes an `audit.checked` line, exit code 0 → AC-4, AC-13
- [x] In the database, change one `detail` on an old line by hand, then `pnpm audit:verify` → prints BROKEN with that line number and `hash_mismatch`, exit code 1 (undo the edit afterwards, or note that the chain is now broken from that line) → AC-4, AC-13
- [x] `pnpm test src/lib/data/audit.test.ts src/lib/admin-gate.test.ts` → all pass → AC-1 to AC-12
- [x] `pnpm typecheck` and `pnpm lint` → clean for the admin and audit files → AC-14
- [x] `pnpm test` → the failing files are the same 8 as before this feature (moments, post, nav, kit-parts, circle-screens, deleted-lookups, and the two moments component files), no new ones → AC-14

## Value sourcing (one step per row of the spec table)
- [x] A line's `seq`, `prevHash` and `hash`: write two lines and confirm line 2's `prevHash` equals line 1's `hash` → AC-1
- [x] `actor.name`: rename a user in the database after a line is written; the old line keeps the old name and a new line takes the new one → AC-1
- [x] Delete lines' `subjectIds`: the author, the Companions, the likers and the Echo authors of the Moment all show in "people" → AC-5
- [x] Reason code on a delete: a Moment deleted because its author removed an Echo shows `reason=moment_author_removed_echo` for the Echo, an account delete shows its counts → AC-5
- [x] `retention.extended` dates: after an admin extends a purge date (with the data function and a reason), the line shows `from=` the old date and `to=` the new one, both `YYYY-MM-DD` → AC-6
- [x] Sign in `ip` and browser: sign in from a second browser; the line shows that browser string cut to 200 characters → AC-8
- [x] Person filter: a username typed in capitals finds the same lines as lower case → AC-10
- [x] Anchor trust: with an old signed `AuditAnchor` row and the older lines gone, the check passes; with a wrong `mac` it reports `bad_anchor` → AC-12

## Acceptance-criteria coverage
- AC-1 … steps 1 of Value sourcing, tests · AC-2 … the walk tests · AC-3 … the parallel write test · AC-4 … the check steps and tamper command · AC-5 … the delete steps · AC-6 … reason and `retention.extended` steps (data level, no admin form yet) · AC-7 … `admin.viewed` in the data tests (no photo or export caller yet) · AC-8 … the sign in steps · AC-9 … the backfill steps · AC-10 … the search steps · AC-11 … the delete steps and the no secret test · AC-12 … the anchor step and walk test · AC-13 … the Check button and `pnpm audit:verify` · AC-14 … the typecheck, lint and full test steps
