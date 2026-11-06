# 0001 Rationale: stack and architecture

## Context

> ⚠️ Premise note: MongoDB was chosen for data that is partly relational (people, Moments, Companions, Echoes). A relational database enforces those links for you and makes questions like "every Moment these two people share" simple joins. For this size the Mongo model still works well, because a Moment can hold its Companion ids in an indexed array. The cost is that your code, not the database, must keep the links valid. The data model spec must record those rules. You chose this knowingly, and it is a fair choice for your familiarity and a one day build.

Moments is a private app for a family and a few close friends: perhaps a few dozen people, a modest number of Moments, and photos as the heavy content. It must work as a website on desktop and be installable on an iPhone home screen. Entry is a typed name plus a shared Circle Key, with no accounts or passwords, and the person is remembered on their device.

The forces: a one day build, one developer comfortable in TypeScript and React, free or near free running cost, large photo uploads from phones, and privacy (the photos are personal). The scope uses the Skateboard approach, so the stack should let the thinnest usable whole ship first and grow release by release. Video is out. Audio on photos may come later.

No code or earlier specs exist. The scope is the only prior document.

## Options considered

### Option 1: One Next.js app, MongoDB Atlas, Cloudflare R2, on Vercel (chosen)

A single Next.js App Router project with Mongoose over Atlas, direct to R2 photo uploads, and a sealed cookie session.

**Pros**:
- One deploy and one language. Matches your comfort and the one day budget.
- All pieces have a usable free tier, and Vercel is the best supported home for Next.js.
- Direct uploads avoid serverless request size limits.
- Mongo is a tool you know.

**Cons**:
- Four vendors (Vercel, Atlas, Cloudflare, plus the code) to set up accounts and secrets for.
- Mongo leaves relational rules to code.
- Free tier limits and Hobby's non commercial terms.

### Option 2: Next.js with Postgres (Neon) and R2, on Vercel

Same shape, with a relational database.

**Pros**:
- The database enforces the links, and Lifeline and Crossroads are plain joins.
- Matches the usual default for data with clear relationships.

**Cons**:
- Not your familiar tool, so slower to a first working build.
- Needs a schema migration step for every change.

### Option 3: Next.js with a bundled platform (Supabase or Firebase)

Database, file storage, and auth from one vendor.

**Pros**:
- Fewest accounts to create, and storage is bundled.
- Quick start for uploads.

**Cons**:
- Their built in auth is built around accounts, which works against name plus shared key entry.
- Free storage and per file limits are tighter, and you are tied to one vendor.

### Option 4: Vite React app with a separate API

A static frontend plus a small API service.

**Pros**:
- Very fast frontend development loop.
- Clear split between screens and server.

**Cons**:
- Two projects to build and deploy, which is the wrong cost for one day.
- No built in server code, so session and upload signing need a second home.

## Rationale

The one day budget and a single TypeScript developer make a monolith the right shape: one Next.js project removes a whole class of integration work, and the scope has no scale or team pressure that would justify services. Vercel is the lowest friction host for Next.js, and its free tier fits a private family app.

MongoDB over Postgres is the engineer's call. It trades database enforced relations for speed and familiarity. At this size and with indexed Companion id arrays, Lifeline is a single lookup, so the usual cost of Mongo does not bite. The known risk is relational rules living in application code, which the data model spec must handle. Postgres on Neon was the recommended runner up, and would be the better choice if Crossroads (shared Moments between two people) turned into complex queries.

Photos go to object storage, never the database, and straight from the browser, because serverless functions cap request size and phone photos are large. R2 was chosen over Vercel Blob because it has more free space and no download fees, which matters for a gallery people reopen often. Video was dropped, which also removes the hardest upload problem. Private signed URLs keep photos inside the Circle.

For entry, the Reinventing auth warning applies in general, but this is not an account system: there are no passwords, emails, or per person credentials to protect. A server side key check plus a sealed cookie from a maintained library is the smallest correct design. A hosted auth vendor would force an email and account model onto a flow that has none. The honest limit is that anyone with the key can claim any name, which a trusted group accepts.

The installable app uses only a web manifest and Apple meta tags. A service worker is the usual source of confusing cache bugs, and nothing in Release 1 needs offline use, so it waits.

Settled without asking, as small internal calls: failed key attempts are counted in Mongo with a TTL index because in memory counters fail across serverless instances; key rotation uses a `keyVersion` in the cookie so a leak is one env change; and upload size and count caps are enforced when the server signs the URL, so the browser cannot bypass them.

## Landscape note

No web check was run (References: none). Tool choices and free tier numbers come from the architect's knowledge as of its training and may be stale. Verify before scaffolding.
