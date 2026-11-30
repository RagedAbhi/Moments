# Verify: invite by email · spec 0020 · updated 2026-11-25
_Steps ticked by owner decision 2026-11-30. They were not run. Untick a step to run it with `/check verify`._

_Steps derived from spec 0020 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Set up first: two accounts with confirmed emails (call them Inviter and Friend), the app running with a real mail service (Gmail or Resend with a verified domain), and an inbox you can read for a third address (New).

## UI / manual

**Circle search and Settings (first email)**
- [x] Circle, type a username that does not exist → "No one found" and an "Invite by email" button appear (the old "Invite them instead" link is gone) → AC-1
- [x] Press it, enter New's address, Send invite → "Invite sent to the address." and an email arrives in New's inbox → AC-2
- [x] Read the email: sender shows "Inviter name via Moments", subject "Inviter first name wants to share a moment with you", the lead line names the inviter, the button says "Join Inviter first name on Moments", the footer says it works once and expires in 7 days, there is no picture → AC-2, AC-13
- [x] Settings, Invite someone → an "Invite by email" box sits above "Or make a link", and "Make an invite link" still makes a one time link as before → AC-3, AC-14
- [x] Send from Settings to a different address → same email arrives → AC-3

**Search sheet and people search (added 2026-11-26)**
- [x] Top bar search, type a word that matches nothing → "Nothing matches" and "Looking for someone who is not here yet? Invite them by email" appear, and pressing it opens the address box → AC-1
- [x] Search for part of a username that exists, such as "abhi" for `ragedabhi` → that person is listed, with the ones whose username starts with "abhi" first → AC-1
- [x] A listed person who is not a friend shows Add as friend (not a link), and pressing it sends a request; a friend is a link to their profile → AC-1
- [x] With people listed, the line "Not who you were looking for? Invite them by email" is still there and opens the address box → AC-1
- [x] Type a new search while the address box is open → the box closes → AC-1
- [x] Circle page search: the same invite option shows under results, reading "Not who you wanted? Invite by email" → AC-1

**Sign up from the email**
- [x] Open the email's button → sign up opens with New's address already in the email field → AC-7
- [x] Change that address to another one and sign up → it works, and the invite is used up → AC-7
- [x] Reopen the same link after sign up, after cancelling, and after expiry → the usual plain "used", "cancelled", "expired" messages → AC-7
- [x] Confirm the new account's email → Inviter's bell shows "name joined from your invite" once, and no "accepted your friend request" for that person → AC-9
- [x] Do the same with a link made by hand → the usual "accepted your friend request" notice appears and no "joined from your invite" → AC-9

**Tagging in New Moment (second email)**
- [x] New Moment, add a photo and a date, type an address into "Who was there" → "Not on Moments yet? Invite them by email" appears when no friend matches → AC-4
- [x] Add New's address → a chip appears with "Invite sent when you share" and nothing has been emailed yet → AC-4
- [x] Cancel the Moment instead of sharing → no email is sent → AC-5
- [x] Share the Moment → the Moment appears in the Album and an email arrives that says "Inviter name shared a moment with you on the date", shows a blurred picture, and the button says "See the moment" → AC-5
- [x] Look at the picture closely, then compare to the real photo → colours and shapes only, no faces and no readable text → AC-6
- [x] Share another Moment with no photo to a different address → the same email arrives with no picture → AC-5
- [x] Sign up from that email and confirm → the Moment now lists New under Shared with, New sees it, and Inviter is friends with New → AC-8
- [x] Before New confirms, check the Moment as a signed out person or as another friend → New has no access → AC-8

**Existing account**
- [x] Settings or Circle search: enter Friend's address → "They already have a Moments account." with an "Add as friend" button, and no email is sent → AC-10
- [x] Press Add as friend → a friend request is sent and Friend's name or username is never shown on screen → AC-10
- [x] In New Moment, add Friend's address → the same message and button, and no chip is added → AC-10
- [x] Enter the address of an account that was created but never confirmed its email → the invite is sent as normal → AC-10

**Limits**
- [x] Send two invites to the same address on the same day → the second says you already sent one today → AC-11
- [x] Check or send to more than 10 addresses in one day → the next one says you have reached today's limit → AC-11
- [x] Hold 20 open emailed invites, then send one more → it says to cancel one first, while "Make an invite link" still works → AC-11
- [x] Tag people until a Moment has 30 places, then add another invite → it is refused with the "as many people as it can hold" message, and the Moment still saves → AC-8, AC-11
- [x] Cancel an invite that was kept on a Moment → its place is given back → AC-8

**Failures and retry**
- [x] Turn the mail service off (wrong password or no API key), send from Settings → "We could not send the invite", and the open invites list shows nothing new → AC-12
- [x] With the mail service still off, share a Moment with an invitee → the Moment is saved, a panel shows "We could not send the invite to the address" with Try again → AC-12
- [x] Turn the mail service back on and press Try again → "Invite sent." appears and the old invite no longer works → AC-12
- [x] Press Share twice quickly → one Moment is saved and only one email is sent → AC-12
- [x] Settings list: an emailed invite shows the address, when it was sent, Resend and Cancel; Resend is refused for 24 hours after a successful send, and a not sent one shows "Try again" → AC-14

**Safety of the text**
- [x] Set your display name to something with angle brackets and a quote, send an invite, and read the sender and subject → neither shows markup nor breaks the header → AC-13
- [x] Enter `a@b.co` in capitals and with spaces → it is stored and shown in lower case; an address like `x@y` or text with a line break is refused → AC-13

## Commands

- [x] `pnpm db:indexes` → builds the new Invite, Moment and daily count indexes with no error → AC-8, AC-11
- [x] `pnpm typecheck && pnpm lint` → clean → AC-1 to AC-14
- [x] `pnpm vitest run src/lib/data/invite-email.test.ts src/app/actions/circle.test.ts src/app/actions/moments-invites.test.ts src/lib/invite-photo.test.ts src/emails src/lib/invite-email-send.test.ts` → all pass → AC-2 to AC-13
- [x] `pnpm build` → completes (a client file that reached a server only module would fail here) → AC-1 to AC-14

## Value sourcing coverage (one step per row of the spec's table)

- [x] Send as a user whose name has two words and one whose name has one word → the first name used in the subject and button is the first word, and the body uses the full name → inviter name, first name
- [x] Send from an account whose configured sender already has a display name → the sender reads "Inviter name via Moments", never the configured name twice → sender
- [x] Open the link in the email and check the address bar → it starts with your `APP_URL` and has a fresh token each send → link
- [x] Compare "works for 7 days" in the footer to the date shown on the Settings list → they agree → days
- [x] Share Moments dated to a year only, to a month, and to a full day → the second email writes each date the way the app shows it → Moment date
- [x] Share a Moment with three photos reordered → the picture comes from the first photo shown on the Moment → which photo
- [x] Sign up from the email → the address is the one the invite was sent to, and a hand made link gives an empty field → sign up prefill
- [x] Send the 10th and 11th invite in one day → the 11th is refused, and after 24 hours it works again → limits counts
- [x] Confirm the new account → the "joined" notice names the new person and goes to the inviter, not the reverse → joined notification

## Acceptance-criteria coverage

- AC-1 … Circle search and Search sheet steps · AC-2 … first email steps · AC-3 … Settings steps · AC-4 … tagging chip steps · AC-5 … share and no photo steps · AC-6 … blurred picture step · AC-7 … sign up steps · AC-8 … confirm, access and place steps · AC-9 … notification steps · AC-10 … existing account steps · AC-11 … limits steps · AC-12 … failures and retry steps · AC-13 … safety of the text steps · AC-14 … Settings list steps
