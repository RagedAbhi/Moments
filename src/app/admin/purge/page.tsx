import Link from "next/link";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { ist } from "@/components/admin/admin-labels";
import { verifyAdmin } from "@/lib/admin-session";
import { lastPurgeRuns, previewPurge, type PreviewRow } from "@/lib/data/purge";
import { PURGE, purgeIsLive } from "@/lib/data/purge-rules";

// Spec 0026 AC-13. What the daily purge did and what it would erase next. Read only: nothing on this page runs, erases
// or edits. It shows kinds, links and dates, never any content.

const STATE_WORDS: Record<PreviewRow["state"], string> = {
  due: "Due",
  claimed: "Being erased",
  history: "Restored copy",
  held: "Held, will be skipped",
};

const KIND_WORDS = {
  moment: "Moment",
  echo: "Echo",
  account: "Account",
} as const;

function PreviewList({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: PreviewRow[];
  empty: string;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-base font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
          {rows.map((row, i) => (
            <li
              key={`${row.kind}-${row.id}-${i}`}
              className="flex flex-col gap-0.5 px-4 py-3 text-sm md:grid md:grid-cols-[8rem_minmax(0,1fr)_13rem_12rem] md:items-center md:gap-4"
            >
              <span className="font-medium">{KIND_WORDS[row.kind]}</span>
              <span className="min-w-0 break-all">
                {row.href ? (
                  <Link
                    href={row.href}
                    className="inline-flex min-h-11 items-center underline"
                  >
                    {row.id}
                  </Link>
                ) : (
                  row.id
                )}
              </span>
              <span className="text-muted">Due {ist(row.dueAt)}</span>
              <span>{STATE_WORDS[row.state]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function Content() {
  const actor = await verifyAdmin();
  const [runs, preview] = await Promise.all([
    lastPurgeRuns(actor),
    previewPurge(actor),
  ]);
  const live = purgeIsLive();

  return (
    <AdminShell current="purge">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1">Purge</h1>
        <p className="text-muted">
          Once a day, deleted Moments, Echoes and accounts past their purge date
          and not under a legal hold are erased for good, with their photo
          files. At most {PURGE.itemCap} items and {PURGE.accountCap} accounts
          go in one run.
        </p>
      </header>

      <section
        aria-labelledby="mode"
        className="flex flex-col gap-1 rounded-control border border-border bg-card p-4"
      >
        <h2 id="mode" className="text-lg font-semibold">
          {live ? "Live: erasing is on" : "Dry run: nothing is erased"}
        </h2>
        <p className="text-sm text-muted">
          {live
            ? "The daily job erases what is due. To go back to a dry run, clear PURGE_LIVE in the host settings."
            : "The daily job only records what it would erase. To turn erasing on, set PURGE_LIVE to 1 in the host settings once the preview below looks right."}
        </p>
      </section>

      <section aria-labelledby="next" className="flex flex-col gap-3">
        <h2 id="next" className="text-lg font-semibold">
          Next run
        </h2>
        <p className="text-sm text-muted">
          Due now: {preview.dueItems}{" "}
          {preview.dueItems === 1 ? "item" : "items"} and {preview.dueAccounts}{" "}
          {preview.dueAccounts === 1 ? "account" : "accounts"}. Held among those
          shown: {preview.held}. Still waiting for their date: {preview.waiting}
          .
        </p>
        <PreviewList
          title="Items"
          rows={preview.items}
          empty="No item is due."
        />
        <PreviewList
          title="Accounts"
          rows={preview.accounts}
          empty="No account is due."
        />
      </section>

      <section aria-labelledby="runs" className="flex flex-col gap-3">
        <h2 id="runs" className="text-lg font-semibold">
          Last {PURGE.runsShown} runs
        </h2>
        {runs.length === 0 ? (
          <p className="text-muted">The job has not run yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
            {runs.map((run) => (
              <li
                key={run.id}
                className="flex flex-col gap-0.5 px-4 py-3 text-sm"
              >
                <span className="font-medium">
                  {ist(run.startedAt)} ·{" "}
                  {run.mode === "live" ? "Live" : "Dry run"} · {run.status}
                  {run.failure ? ` (${run.failure})` : ""}
                </span>
                <span className="text-muted">
                  {run.counts.moments} Moments, {run.counts.echoes} Echoes,{" "}
                  {run.counts.accounts} accounts, {run.counts.restoredCopies}{" "}
                  restored copies, {run.counts.files} files. Held and skipped:{" "}
                  {run.counts.skippedHeld}. Accounts waiting:{" "}
                  {run.counts.notDue}. Left for next time: {run.counts.left}.
                  Failed: {run.counts.failed}.
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminShell>
  );
}

export default function PurgePage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
