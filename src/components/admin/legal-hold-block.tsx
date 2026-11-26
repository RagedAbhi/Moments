import Link from "next/link";
import { utc } from "@/components/admin/admin-labels";
import { ExportButton, ExtendForm, PlaceHoldOnItemForm, ReleaseHoldForm } from "@/components/admin/legal-hold-forms";
import type { HoldView } from "@/lib/data/legal-holds";

// Spec 0025 AC-15. The Legal hold block on a deleted Moment, Echo or person page: active and past holds with links to
// their requests, then Place hold and Extend. Only an admin ever sees this; nothing here reaches a person's screens.

export function HeldBadge() {
  return (
    <span className="inline-flex items-center rounded-control border border-border-strong px-2 py-0.5 text-sm font-medium">
      Held
    </span>
  );
}

export type ItemHold = HoldView & { reference: string; requestStatus: "open" | "closed" };

export function LegalHoldBlock({
  kind,
  pageId,
  target,
  holds,
  requests,
  deleted,
}: {
  kind: "moment" | "echo" | "account";
  /** The id of the page (the item's own id, or the person's id). */
  pageId: string;
  /** What the Place hold form sends: the item id, or the username for an account. */
  target: string;
  holds: ItemHold[];
  requests: { id: string; label: string }[];
  /** Only a deleted item can be held, extended or exported. */
  deleted: boolean;
}) {
  const active = holds.filter((h) => h.active);
  return (
    <section aria-labelledby="legal-hold" className="flex flex-col gap-3 rounded-control border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="legal-hold" className="text-lg font-semibold">
          Legal hold
        </h2>
        {active.length > 0 ? <HeldBadge /> : null}
      </div>
      <p className="text-sm text-muted">
        {active.length > 0
          ? "A hold keeps this from being erased and from being restored. Nobody else is told."
          : deleted
            ? "Not held. A hold is placed under a recorded request."
            : "Only a deleted item can be held."}
      </p>

      {holds.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border rounded-control border border-border">
          {holds.map((hold) => (
            <li key={hold.id} className="flex flex-col gap-2 px-3 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium">{hold.active ? "Active" : "Released"}</span>
                <Link href={`/admin/requests/${hold.requestId}`} className="inline-flex min-h-11 items-center break-words underline">
                  Request {hold.reference}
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
              {hold.active ? <ReleaseHoldForm holdId={hold.id} requestId={hold.requestId} kind={kind} pageId={pageId} /> : null}
            </li>
          ))}
        </ul>
      ) : null}

      {deleted ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <PlaceHoldOnItemForm kind={kind} target={target} pageId={pageId} requests={requests} />
          <ExtendForm kind={kind} targetId={pageId} />
          <ExportButton kind={kind} targetId={pageId} />
        </div>
      ) : null}
    </section>
  );
}
