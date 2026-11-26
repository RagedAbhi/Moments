import Link from "next/link";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { one, utc } from "@/components/admin/admin-labels";
import { LoadMore } from "@/components/admin/item-views";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { verifyAdmin } from "@/lib/admin-session";
import { parseRequestStatus } from "@/lib/data/hold-rules";
import { listRequests } from "@/lib/data/legal-holds";

// Spec 0025 AC-15. The Requests list. Filtering and searching are a GET and change nothing.
async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await verifyAdmin();
  const raw = await searchParams;
  const status = parseRequestStatus(one(raw.status));
  const q = one(raw.q);
  const page = await listRequests(actor, { status, q, after: one(raw.after) });

  const next = new URLSearchParams();
  if (status !== "all") next.set("status", status);
  if (q) next.set("q", q);
  if (page.next) next.set("after", page.next);

  return (
    <AdminShell current="requests">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-h1">Requests</h1>
          <p className="text-muted">Requests from an authority, and the holds placed under them. People never see any of this.</p>
        </div>
        <Link href="/admin/requests/new" className="inline-flex min-h-11 items-center rounded-control bg-accent px-4 text-sm font-medium text-accent-foreground">
          New request
        </Link>
      </header>

      <form method="get" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Reference or authority" name="q" defaultValue={q} maxLength={64} spellCheck={false} />
        <label className="flex flex-col gap-1 text-sm">
          Show
          <select name="status" defaultValue={status} className="min-h-11 rounded-control border border-border-strong bg-card px-3 text-base">
            <option value="all">All</option>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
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
                href={`/admin/requests/${row.id}`}
                className="flex flex-col gap-1 px-4 py-3 hover:bg-raised md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_9rem_minmax(0,1fr)] md:items-center md:gap-4"
              >
                <span className="min-w-0 break-words font-medium">{row.reference}</span>
                <span className="min-w-0 break-words text-sm text-muted">{row.authority}</span>
                <span className="text-sm text-muted">{utc(row.receivedOn).slice(0, 10)}</span>
                <span className="text-sm">
                  {row.status === "open" ? "Open" : "Closed"}
                  {row.activeHolds > 0 ? ` · ${row.activeHolds} held` : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : page.notice ? null : (
        <p className="text-muted">No requests yet.</p>
      )}
      <LoadMore href={page.next ? `/admin/requests?${next.toString()}` : null} />
    </AdminShell>
  );
}

export default function RequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={null}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
