# 0013 Rationale: Redesign the Hearth and the Moment cards

## Context

> ⚠️ Premise note: the scope row for feature 16 says the feed stays "friends first", but the Hearth has no such order. It lists the Moments you are a Companion in, newest shared first, and every one of them is from your Circle already. This spec keeps newest shared first and does not add an ordering. The row also talks about `MomentCard` as if screens use it, but only `/styleguide` does today; the Hearth uses `Post`.

The Hearth is the screen people open most, and it is the one the redesign is meant to lift. Spec 0010 built a working feed: a post with a carousel, likes, Echo previews and an inline Echo field. Spec 0012 gave the whole app calmer tokens, a `DropdownMenu` and a `Dialog` that becomes a bottom sheet on phones. What is missing is the layout and rhythm of the Hearth itself: no sense of when things were shared, no reminder of past Moments, a post whose parts all look equal, an Echo field on every card that makes cards long, and no quick actions menu.

Forces that shaped the design:
- The feed is a cursor list read in pages of 10 from the server, in newest shared first order. Anything that regroups or reorders on the server would touch the cursor and the paging that already work.
- Nothing stores the viewer's time zone, and the server renders the first page. Anything that says "Today" has to come from the browser.
- Event dates are free text of three shapes (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`), so only some Moments can say "on this day".
- Echo access rules (friend, former friend, reader, full) already live in the data layer and the card. They must not be copied into new places.
- One builder, a family sized audience, no scale pressure, and photos must stay private.
- Phone first: cards have to stay short and tappable, and the phone layout work (feature 18) comes after this.

Without a decision, the Hearth stays a plain list of equal cards and each new idea (headings, the strip, the panel) gets bolted on separately.

## Options considered

### Option 1: Reshape `Post` in place and add small new parts

Keep `Post`, `FeedList` and the feed data flow. Restyle the post, move the Echo field into a panel, and add four small parts (menu, panel, strip, headings). Headings and the strip are computed in the browser.

**Pros**:
- Keeps the paging, cursor, like and Echo logic and their tests.
- Every new part is small, testable and replaceable on its own.
- No data model change and no new index.

**Cons**:
- Browser only headings and strip appear just after load and shift content slightly.
- `Post` carries both feed and page variants, so it keeps some branching.

### Option 2: Build a new card component and retire `Post` (strangler)

Write a new `HearthCard` beside `Post`, switch the Hearth to it, then retire `Post` once the Moment page moves too.

**Pros**:
- A clean card with no leftover branching.
- Old and new can run side by side while it is tried.

**Cons**:
- Two cards to keep in step for a while, and the Moment page still needs the old one or a second rewrite.
- Re implements like and Echo wiring that already works and is tested.
- More work than the change deserves for a family sized app.

### Option 3: Change the Hearth page only and leave `Post` alone

Add headings and the strip, and restyle around the existing post.

**Pros**:
- Smallest change and smallest risk.

**Cons**:
- Does not deliver the photo first card, the menu, the panel or the morph, which are most of the feature's intent.
- Leaves the long inline Echo field on every card.

## Rationale

Option 1 fits the forces. The paging, cursor and access rules are the risky parts and they already work, so the redesign should not touch them. Reshaping `Post` keeps that logic and its tests, and the four new parts are independent and small, which suits a Skateboard build: the reshaped post ships first, the rest follow in thin slices. Option 2 would double the card code for a benefit (a tidy component) that is not worth it at this size, and Option 3 would leave most of the feature's intent undone.

Grouping and the strip run in the browser because nothing stores a time zone and the server cannot know the viewer's day. The cost is a small shift after load, which is accepted over adding a time zone cookie and a fallback. Grouping by when it was shared (not the event date) matches the feed order, so headings are contiguous and never jump. The strip is loaded after the page shows so a slow or failed read can never hold up the Hearth. Moving the Echo field into a panel is the main behavior change: it keeps cards short and gives writing one place. The runner up (keep the inline field and use the panel to read only) keeps today's one tap reply but leaves the cards as long as they are now.

The view transition uses the browser feature through React's `ViewTransition` (already in React 19.3 and documented in the Next 16 guide), so it needs no new package and degrades to a normal navigation. Reusing `DropdownMenu` and `Dialog` from spec 0012 means the menu and panel bring no new interaction code to get right.

The engineer chose the recommended answer on every question; the picks recorded in `index.md` under "Decisions made with you" are those answers.
