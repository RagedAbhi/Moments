import Link from "next/link";
import { Suspense } from "react";
import { AuditCheck } from "@/components/admin/audit-check";
import { utc } from "@/components/admin/admin-labels";
import { AdminShell } from "@/components/admin/admin-shell";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { verifyAdmin } from "@/lib/admin-session";
import { auditHead, searchAudit, type AuditFilter } from "@/lib/data/audit";
import { AUDIT_KINDS } from "@/lib/data/audit-rules";

// Spec 0023 AC-10, AC-13. The audit log: newest first, 50 to a page, searchable, with the chain check. Searching is a
// GET and changes nothing; the one change (the check line) is a Server Action POST.
type Params = Promise<Record<string, string | string[] | undefined>>;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

async function Content({ searchParams }: { searchParams: Params }) {
  await verifyAdmin();
  const raw = await searchParams;
  const filter: AuditFilter = {
    person: one(raw.person),
    item: one(raw.item),
    kind: one(raw.kind),
    from: one(raw.from),
    to: one(raw.to),
    after: one(raw.after),
  };
  const [page, head] = await Promise.all([searchAudit(filter), auditHead()]);

  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) if (value && key !== "after") next.set(key, value);
  if (page.next) next.set("after", String(page.next));

  return (
    <AdminShell current="audit">
      <header className="flex flex-col gap-1">
        <Link href="/admin" className="text-sm text-muted underline">
          Back to admin
        </Link>
        <h1 className="text-h1">Audit log</h1>
        <p className="break-all text-muted">Head: {head ? `line ${head.seq}, hash ${head.hash}` : "no lines yet"}</p>
      </header>

      <AuditCheck />

      <form method="get" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Person (username)" name="person" defaultValue={filter.person} autoCapitalize="none" spellCheck={false} />
        <Field label="Item id" name="item" defaultValue={filter.item} spellCheck={false} />
        <label className="flex flex-col gap-1 text-sm">
          Kind
          <select name="kind" defaultValue={filter.kind} className="min-h-11 rounded-control border border-border-strong bg-card px-3 text-base">
            <option value="">Any kind</option>
            <option value="admin.*">All admin kinds</option>
            {AUDIT_KINDS.filter((kind) => !kind.startsWith("admin.") || kind === "admin.viewed").map((kind) => (
              <option key={kind} value={kind}>
                {kind}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From (YYYY-MM-DD)" name="from" defaultValue={filter.from} />
          <Field label="To (YYYY-MM-DD)" name="to" defaultValue={filter.to} />
        </div>
        <div>
          <SubmitButton busyLabel="Searching…">Search</SubmitButton>
        </div>
      </form>

      {page.notice ? <p className="text-muted">{page.notice}</p> : null}
      <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
        {page.rows.map((row) => (
          <li key={row.seq} className="flex flex-col gap-0.5 px-4 py-3 text-sm">
            <span className="font-medium">
              #{row.seq} · {row.kind}
              {row.targetKind ? ` · ${row.targetKind}${row.targetId ? ` ${row.targetId}` : ""}` : ""}
            </span>
            <span className="text-muted">
              {utc(row.at)} · by {row.actorName ?? row.actorKind}
              {row.subjects.length ? ` · people: ${row.subjects.join(", ")}` : ""}
            </span>
            {row.reason ? <span>Reason: {row.reason}</span> : null}
            {row.detail ? <span className="text-muted">{row.detail}</span> : null}
            {row.ip ? (
              <span className="text-muted">
                {row.ip} · {(row.userAgent ?? "").slice(0, 80)}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {page.next ? (
        <Link href={`/admin/audit?${next.toString()}`} className="text-sm underline">
          Next
        </Link>
      ) : null}
    </AdminShell>
  );
}

export default function AuditPage({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={null}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
