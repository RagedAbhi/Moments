import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { ist } from "@/components/admin/admin-labels";
import { ActivityList } from "@/components/admin/activity-list";
import { personActivity } from "@/lib/data/admin-activity";
import { Facts, StatusBadge } from "@/components/admin/item-views";
import { verifyAdmin } from "@/lib/admin-session";
import { getPerson, type PersonDetail } from "@/lib/data/admin-console";
import { LegalHoldBlock } from "@/components/admin/legal-hold-block";
import { isDataError } from "@/lib/data/errors";
import { holdsFor, openRequestChoices } from "@/lib/data/legal-holds";

// Spec 0024 AC-6. One person. No password data, no tokens, no addresses or devices: sign in lines show time and result.
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const actor = await verifyAdmin();
  const { id } = await params;
  let person: PersonDetail;
  try {
    person = await getPerson(actor, id);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) notFound();
    throw error;
  }
  const [holds, requests, activity] = await Promise.all([
    holdsFor(actor, "account", person.id),
    person.deleted ? openRequestChoices(actor) : [],
    personActivity(actor, person.id),
  ]);

  return (
    <AdminShell current="people" width="feed">
      <header className="flex flex-col gap-2">
        <Link href="/admin/people" className="text-sm text-muted underline">
          Back to People
        </Link>
        <h1 className="break-words text-h1">
          {person.purgedAt ? "Erased account" : person.displayName}
        </h1>
        {person.purgedAt ? (
          <p className="text-sm text-muted">
            Erased for good on {ist(person.purgedAt)}. Nothing but this record
            is left.
          </p>
        ) : (
          <StatusBadge
            deleted={Boolean(person.deleted)}
            daysLeft={person.deleted?.daysLeft}
          />
        )}
      </header>

      <Facts
        items={
          person.purgedAt
            ? [
                ["Joined", ist(person.joinedAt)],
                [
                  "Deleted",
                  person.deleted ? ist(person.deleted.at) : "Unknown",
                ],
                ["Erased", ist(person.purgedAt)],
                ["Id", <code key="i">{person.id}</code>],
              ]
            : [
                ["Username", `@${person.username}`],
                [
                  "Email",
                  person.email
                    ? `${person.email} (${person.emailConfirmed ? "confirmed" : "not confirmed"})`
                    : "None",
                ],
                ["Joined", ist(person.joinedAt)],
                [
                  "Last seen (last page visit)",
                  person.lastSeenAt ? ist(person.lastSeenAt) : "Never",
                ],
                ...(person.deleted
                  ? ([
                      ["Deleted", ist(person.deleted.at)],
                      [
                        "Undo until",
                        person.deleted.undoUntil
                          ? ist(person.deleted.undoUntil)
                          : "Over",
                      ],
                      [
                        "Erased on or after",
                        person.deleted.purgeAfter
                          ? ist(person.deleted.purgeAfter)
                          : "Not set",
                      ],
                    ] as [string, string][])
                  : []),
                ["Moments written", String(person.counts.moments)],
                ["Echoes written", String(person.counts.echoes)],
                ["Circle size", String(person.counts.circle)],
                [
                  "Invites (until 30 days after expiry)",
                  String(person.counts.invites),
                ],
                ["Id", <code key="i">{person.id}</code>],
              ]
        }
      />

      {person.purgedAt ? null : (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link
            href={`/admin/moments?author=${person.username}`}
            className="inline-flex min-h-11 items-center underline"
          >
            Their Moments
          </Link>
          <Link
            href={`/admin/echoes?author=${person.username}`}
            className="inline-flex min-h-11 items-center underline"
          >
            Their Echoes
          </Link>
          <Link
            href={`/admin/audit?person=${person.username}`}
            className="inline-flex min-h-11 items-center underline"
          >
            Audit log for this person
          </Link>
        </p>
      )}

      {!person.purgedAt && (person.deleted || holds.length > 0) ? (
        <LegalHoldBlock
          kind="account"
          pageId={person.id}
          target={person.username}
          holds={holds}
          requests={requests}
          deleted={Boolean(person.deleted)}
        />
      ) : null}

      <section aria-labelledby="activity" className="flex flex-col gap-2">
        <h2 id="activity" className="text-lg font-semibold">
          Activity
        </h2>
        <p className="text-sm text-muted">
          Everything logged for this person, newest first, in Indian time.
        </p>
        <ActivityList
          lines={activity}
          empty="No activity has been logged yet."
        />
      </section>
    </AdminShell>
  );
}

export default function PersonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}
