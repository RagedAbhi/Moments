import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { utc } from "@/components/admin/admin-labels";
import { Facts } from "@/components/admin/item-views";
import { HeldBadge } from "@/components/admin/legal-hold-block";
import { AddNoteForm, CloseRequestForm, ExportButton, PlaceHoldOnRequestForm, ReleaseHoldForm } from "@/components/admin/legal-hold-forms";
import { verifyAdmin } from "@/lib/admin-session";
import { isDataError } from "@/lib/data/errors";
import { getRequest, type RequestDetail } from "@/lib/data/legal-holds";

// Spec 0025 AC-15. One request: its facts, notes, holds, and the forms to add a note, hold a target, close it.
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const actor = await verifyAdmin();
  const { id } = await params;
  let request: RequestDetail;
  try {
    request = await getRequest(actor, id);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) notFound();
    throw error;
  }
  const open = request.status === "open";
  const active = request.holds.filter((h) => h.active);

  return (
    <AdminShell current="requests" width="feed">
      <header className="flex flex-col gap-2">
        <Link href="/admin/requests" className="text-sm text-muted underline">
          Back to Requests
        </Link>
        <h1 className="break-words text-h1">{request.reference}</h1>
        <span className="text-sm text-muted">{open ? "Open" : `Closed ${request.closedAt ? utc(request.closedAt) : ""}`}</span>
      </header>

      <Facts
        items={[
          ["Authority", request.authority],
          ["Received", utc(request.receivedOn).slice(0, 10)],
          ["Recorded", `${utc(request.createdAt)} by ${request.createdBy}`],
          ["What was asked", <span key="s" className="whitespace-pre-wrap">{request.summary}</span>],
          ["Id", <code key="i">{request.id}</code>],
        ]}
      />

      <section aria-labelledby="holds" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="holds" className="text-lg font-semibold">
            Holds
          </h2>
          {active.length > 0 ? <HeldBadge /> : null}
        </div>
        {request.holds.length === 0 ? (
          <p className="text-muted">Nothing held under this request.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
            {request.holds.map((hold) => (
              <li key={hold.id} className="flex flex-col gap-2 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">{hold.active ? "Active" : "Released"}</span>
                  <span className="text-muted">{hold.targetKind === "account" ? "Account" : hold.targetKind === "echo" ? "Echo" : "Moment"}</span>
                  <Link href={hold.href} className="inline-flex min-h-11 items-center break-words underline">
                    {hold.label}
                  </Link>
                </div>
                <span className="break-words text-muted">
                  Placed {utc(hold.placedAt)} by {hold.placedBy}: {hold.reason}
                </span>
                {!hold.active && hold.releasedAt ? (
                  <span className="break-words text-muted">
                    Released {utc(hold.releasedAt)} by {hold.releasedBy}: {hold.releaseReason}
                  </span>
                ) : null}
                {hold.active ? <ReleaseHoldForm holdId={hold.id} requestId={request.id} kind={hold.targetKind} pageId={hold.targetId} /> : null}
              </li>
            ))}
          </ul>
        )}
        {open ? <PlaceHoldOnRequestForm requestId={request.id} /> : <p className="text-sm text-muted">This request is closed. It takes notes only.</p>}
      </section>

      <section aria-labelledby="notes" className="flex flex-col gap-3">
        <h2 id="notes" className="text-lg font-semibold">
          Notes
        </h2>
        {request.notes.length === 0 ? (
          <p className="text-muted">No notes yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
            {request.notes.map((note, i) => (
              <li key={i} className="flex flex-col gap-1 px-4 py-3 text-sm">
                <span className="text-muted">
                  {utc(note.at)} · {note.by}
                </span>
                <span className="whitespace-pre-wrap break-words">{note.text}</span>
              </li>
            ))}
          </ul>
        )}
        <AddNoteForm requestId={request.id} />
      </section>

      <ExportButton request targetId={request.id} />

      {open ? <CloseRequestForm requestId={request.id} /> : null}
    </AdminShell>
  );
}

export default function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}
