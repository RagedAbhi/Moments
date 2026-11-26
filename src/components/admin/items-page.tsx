import { AdminShell } from "@/components/admin/admin-shell";
import { one } from "@/components/admin/admin-labels";
import { ItemList, LoadMore } from "@/components/admin/item-views";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { verifyAdmin } from "@/lib/admin-session";
import {
  listEchoes,
  listMoments,
  type ItemFilter,
} from "@/lib/data/admin-console";

// Spec 0024 AC-4, AC-5. One list page for Moments and for Echoes. Searching is a GET and changes nothing.
type Params = Promise<Record<string, string | string[] | undefined>>;

export async function ItemsPage({
  kind,
  searchParams,
}: {
  kind: "moment" | "echo";
  searchParams: Params;
}) {
  const actor = await verifyAdmin();
  const raw = await searchParams;
  const filter: ItemFilter = {
    author: one(raw.author),
    from: one(raw.from),
    to: one(raw.to),
    status: one(raw.status),
    id: one(raw.id),
    after: one(raw.after),
  };
  const page =
    kind === "moment"
      ? await listMoments(actor, filter)
      : await listEchoes(actor, filter);

  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(filter))
    if (value && key !== "after") next.set(key, value);
  if (page.next) next.set("after", page.next);
  const base = kind === "moment" ? "/admin/moments" : "/admin/echoes";
  const noun = kind === "moment" ? "Moments" : "Echoes";

  return (
    <AdminShell current={kind === "moment" ? "moments" : "echoes"}>
      <header className="flex flex-col gap-1">
        <h1 className="text-h1">{noun}</h1>
        <p className="text-muted">
          Live and deleted {noun.toLowerCase()} in one list, newest change
          first. Deleted ones are labelled.
        </p>
      </header>

      <form
        method="get"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        <Field
          label="Author (username)"
          name="author"
          defaultValue={filter.author}
          autoCapitalize="none"
          spellCheck={false}
          maxLength={64}
        />
        <Field
          label={`${kind === "moment" ? "Moment" : "Echo"} id`}
          name="id"
          defaultValue={filter.id}
          spellCheck={false}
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
        <Field
          label="From (YYYY-MM-DD)"
          name="from"
          defaultValue={filter.from}
        />
        <Field label="To (YYYY-MM-DD)" name="to" defaultValue={filter.to} />
        <div className="flex items-end">
          <SubmitButton busyLabel="Searching…">Search</SubmitButton>
        </div>
      </form>

      {page.notice ? <p className="text-muted">{page.notice}</p> : null}
      {page.rows.length > 0 ? <ItemList rows={page.rows} /> : null}
      <LoadMore href={page.next ? `${base}?${next.toString()}` : null} />
    </AdminShell>
  );
}
