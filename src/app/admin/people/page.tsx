import Link from "next/link";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { ist, one } from "@/components/admin/admin-labels";
import { LoadMore, StatusBadge } from "@/components/admin/item-views";
import { HeldBadge } from "@/components/admin/legal-hold-block";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { verifyAdmin } from "@/lib/admin-session";
import { listPeople, type PersonFilter } from "@/lib/data/admin-console";

// Spec 0024 AC-3. The People list. Searching is a GET and changes nothing.
type Params = Promise<Record<string, string | string[] | undefined>>;

async function Content({ searchParams }: { searchParams: Params }) {
  const actor = await verifyAdmin();
  const raw = await searchParams;
  const filter: PersonFilter = {
    q: one(raw.q),
    status: one(raw.status),
    after: one(raw.after),
  };
  const page = await listPeople(actor, filter);

  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(filter))
    if (value && key !== "after") next.set(key, value);
  if (page.next) next.set("after", page.next);

  return (
    <AdminShell current="people">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1">People</h1>
        <p className="text-muted">
          Newest account first. Accounts still waiting to confirm their email
          are not listed.
        </p>
      </header>

      <form
        method="get"
        className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]"
      >
        <Field
          label="Username, name or email"
          name="q"
          defaultValue={filter.q}
          autoCapitalize="none"
          spellCheck={false}
          maxLength={64}
        />
        <label className="flex flex-col gap-1 text-sm">
          Show
          <select
            name="status"
            defaultValue={filter.status || "all"}
            className="min-h-11 rounded-control border border-border-strong bg-card px-3 text-base"
          >
            <option value="all">All</option>
            <option value="live">Live</option>
            <option value="deleted">Deleted</option>
          </select>
        </label>
        <div className="flex items-end">
          <SubmitButton busyLabel="Searching…">Search</SubmitButton>
        </div>
      </form>

      {page.notice ? <p className="text-muted">{page.notice}</p> : null}
      {page.rows.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
          {page.rows.map((row) => (
            <li key={row.id}>
              <Link
                href={`/admin/people/${row.id}`}
                className="flex flex-col gap-1 px-4 py-3 hover:bg-raised md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_13rem_minmax(0,1fr)] md:items-center md:gap-4"
              >
                <span className="min-w-0 break-words font-medium">
                  {row.purgedAt
                    ? "Erased account"
                    : `${row.displayName} (@${row.username})`}
                </span>
                <span className="min-w-0 break-all text-sm text-muted">
                  {row.purgedAt
                    ? `Erased on ${ist(row.purgedAt)}`
                    : (row.email ?? "No email")}
                </span>
                <span className="text-sm text-muted">
                  Joined {ist(row.joinedAt)}
                  <br />
                  Last seen {row.lastSeenAt ? ist(row.lastSeenAt) : "never"}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5 text-sm">
                  <StatusBadge
                    deleted={Boolean(row.deleted)}
                    daysLeft={row.deleted?.daysLeft}
                  />
                  {row.held ? <HeldBadge /> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <LoadMore href={page.next ? `/admin/people?${next.toString()}` : null} />
    </AdminShell>
  );
}

export default function PeoplePage({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={null}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
