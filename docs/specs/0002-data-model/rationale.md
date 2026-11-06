# 0002. Rationale: data model

## Context

> ⚠️ Premise note: The data here is relational. People, friendships, tags and access rules are links between things, and the access rule ("can this person open this Moment?") depends on three of those links at once. Document databases are weakest here, because the database will not stop a tag pointing at a missing person or a friendship being duplicated. MongoDB was chosen in spec 0001 and is kept, so this spec compensates with unique indexes where they can do the job and a single tested rules module for the rest. Separately, this spec assumes a sign in design (passwords, sessions, email) that has no spec yet, and it reverses 0001's shared Circle Key. Those need their own spec before the account screens are built, and the topic here spans five behaviours (accounts, friends, Moments, Echoes, invites and notifications). This spec fixes only how they are stored and who may see what.

Moments is a private album for family and close friends. Early scope assumed one shared key and one Circle for everybody. During this design the picture changed: each person has an account, a Circle is a personal friend list built by request and acceptance, a Moment is visible only to the people who were there, and a person with no friends can still keep Moments for themselves. People who are not in the app are invited by a one time link.

The forces: a one day build by one developer, free tier hosting (Atlas 512 MB), photos in R2 (not in the database), a phone first interface where the Hearth must load fast, and a trusted audience that still deserves real privacy because the content is personal photos and stories. The stack is fixed by 0001. The model has to serve three features without a rebuild: Pin a Moment, Echoes, and Lifeline.

Without a decided model each feature would invent its own shape for people and sharing, and the access rule would end up copied into many queries.

## Options considered

### Option 1: Separate collections linked by ids, rules in code

Each concept (user, friendship, Moment, Echo, Keepsake, invite, notification) is its own collection. Cross references are stored ids. One module checks the rules and owns every write.

**Pros**:
- Each list screen is one indexed query (Hearth and Lifeline on `companionIds`).
- Echoes and Keepsakes can grow without hitting document size limits, and are easy to delete or page.
- Fits Mongoose and the pattern 0001 expected.

**Cons**:
- The database enforces almost nothing, so correctness depends on code and tests.
- Deleting a Moment is several writes with no transaction by default.

### Option 2: Embed Echoes and Keepsakes inside the Moment document

A Moment holds its Echoes (each with its Keepsakes) as arrays. Fewer collections and one read per Moment.

**Pros**:
- One read opens a whole Moment, and deleting it is one write.
- Fewer indexes.

**Cons**:
- Many people adding Echoes to one document at once means more write contention and risk of the 16 MB document limit.
- Editing or deleting one Echo means rewriting an array element. Notifications and mentions need to point into the array.
- You chose separate Keepsakes explicitly.

### Option 3: A relational database (Postgres) instead of MongoDB

Friendships, tags and access become foreign keys, joins and one transaction per delete.

**Pros**:
- The database enforces links and cascades, which is what this data needs.
- The access rule becomes a join, not code.

**Cons**:
- Reverses the stack decision in 0001 that you made deliberately, and adds a second tool to learn for a one day build.
- Free tiers and Vercel integration are good but it is new setup you did not ask for.

## Rationale

Option 1 fits the forces. The screens that matter (Hearth, Lifeline, an Echo list) each read one slice by one key, and `companionIds` as an indexed array answers both Hearth and Lifeline without joins. Embedding (Option 2) fails the moment two Companions add Echoes close together, and you asked for Keepsakes to be separate. A relational database (Option 3) is technically the better match for friendships and access, and I would pick it on a blank page. But you chose MongoDB for familiarity, the scale is a handful of people, and the weaknesses are covered by unique indexes (`username`, `pairKey`, `tokenHash`) for the races that matter and a tested module for the rest. Accepting that cost knowingly is the tradeoff: the first bug in the rules module is a privacy bug, so it is the one place tests are not optional.

Smaller calls follow the same lens. `eventSortKey` is a stored derived value, which I normally avoid, but it exists only to be indexed for sorting by event date and one module writes it. Access by mention is not stored on the Moment; it is read from the Echoes (a cross check found a stored list could drift or race with a delete). Soft deletes are not used: a deleted Moment really leaves, because a family album should honour delete. `createdAt` alone is stored because nothing can be edited yet. Argon2id is the current default recommendation for password hashing, and a prebuilt package avoids a compile step on Vercel. Returning "not found" for a Moment you cannot see stops people learning that something private exists.
