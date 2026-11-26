import Link from "next/link";
import type { ReactNode } from "react";
import { Banner } from "@/components/ui/banner";
import { cn } from "@/lib/cn";
import type {
  DeletedBanner,
  EchoView,
  ItemRow,
  Photo,
  PersonRef,
} from "@/lib/data/admin-console";
import type { AuditRow } from "@/lib/data/audit";
import { HeldBadge } from "./legal-hold-block";
import { utc } from "./admin-labels";

// Spec 0024 AC-4, AC-5, AC-7, AC-8, AC-12, AC-15. Small server rendered pieces the console pages share.

export function StatusBadge({
  deleted,
  daysLeft,
}: {
  deleted: boolean;
  daysLeft?: number | null;
}) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-xs font-medium",
        deleted
          ? "border-danger text-danger"
          : "border-border-strong text-muted",
      )}
    >
      {deleted
        ? `Deleted${daysLeft != null ? ` · ${daysLeft} days left` : ""}`
        : "Live"}
    </span>
  );
}

export function PersonLink({ person }: { person: PersonRef }) {
  return (
    <Link href={`/admin/people/${person.id}`} className="underline">
      {person.deleted ? "Former member" : person.displayName} (@
      {person.username})
    </Link>
  );
}

/** The rows of a Moments or Echoes list: stacked on a phone, columns from `md`. */
export function ItemList({ rows }: { rows: ItemRow[] }) {
  return (
    <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
      {rows.map((row) => (
        <li key={`${row.kind}-${row.id}-${row.deleted}`}>
          <Link
            href={`/admin/${row.kind === "moment" ? "moments" : "echoes"}/${row.id}`}
            className="flex flex-col gap-1 px-4 py-3 hover:bg-raised md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_9rem_minmax(0,1.4fr)] md:items-center md:gap-4"
          >
            <span className="min-w-0 break-words font-medium">
              {row.snippet || "(no text)"}
            </span>
            <span className="min-w-0 break-words text-sm text-muted">
              {row.author.deleted ? "Former member" : row.author.displayName} (@
              {row.author.username})
            </span>
            <span className="text-sm text-muted">{utc(row.at)}</span>
            <span className="flex min-w-0 flex-col gap-0.5 text-sm">
              <StatusBadge
                deleted={row.deleted}
                daysLeft={row.banner?.daysLeft}
              />
              {row.held ? <HeldBadge /> : null}
              {row.banner ? (
                <span className="break-words text-muted">
                  {row.banner.reasonType ?? row.banner.reasonWords} · by{" "}
                  {row.banner.deletedBy}
                </span>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function LoadMore({ href }: { href: string | null }) {
  return href ? (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center text-sm underline"
    >
      Load more
    </Link>
  ) : null;
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PhotoGrid({ photos }: { photos: Photo[] }) {
  if (photos.length === 0) return null;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
      {photos.map((photo) => (
        <li key={photo.id} className="flex flex-col gap-1">
          <a
            href={photo.fullUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="block overflow-hidden rounded-control border border-border"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a private signed link that expires in 15 minutes */}
            <img
              src={photo.thumbUrl}
              alt={photo.caption ?? "A photo in this item"}
              width={photo.width}
              height={photo.height}
              loading="lazy"
              className="aspect-square w-full object-cover"
            />
          </a>
          {photo.caption ? (
            <span className="break-words text-xs text-muted">
              {photo.caption}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function EchoBlocks({ echoes }: { echoes: EchoView[] }) {
  if (echoes.length === 0) return <p className="text-muted">No Echoes.</p>;
  return (
    <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
      {echoes.map((echo) => (
        <li key={echo.id} className="flex flex-col gap-2 px-4 py-3">
          <p className="whitespace-pre-wrap break-words">{echo.text}</p>
          <p className="text-sm text-muted">
            <PersonLink person={echo.author} /> · {utc(echo.madeAt)} ·{" "}
            <Link href={`/admin/echoes/${echo.id}`} className="underline">
              Open
            </Link>
          </p>
          <PhotoGrid photos={echo.photos} />
        </li>
      ))}
    </ul>
  );
}

export function DeletedBannerView({ banner }: { banner: DeletedBanner }) {
  return (
    <Banner tone="info">
      <div className="flex flex-col gap-1">
        <strong>
          Deleted {utc(banner.deletedAt)} by {banner.deletedBy}
        </strong>
        <span>
          {banner.reasonWords}
          {banner.reasonType ? ` · ${banner.reasonType}` : ""}
        </span>
        {banner.note ? (
          <span className="break-words">Note: {banner.note}</span>
        ) : null}
        <span>
          Erased for good on or after {utc(banner.purgeAfter)} (
          {banner.daysLeft} days left).
        </span>
        {banner.extensions.map((ext, i) => (
          <span key={i} className="break-words text-sm">
            Kept longer by {ext.by} on {utc(ext.at)}: {ext.note} (from{" "}
            {utc(ext.from)} to {utc(ext.to)})
          </span>
        ))}
      </div>
    </Banner>
  );
}

export function History({
  rows,
  logHref,
}: {
  rows: AuditRow[];
  logHref: string;
}) {
  return (
    <section aria-labelledby="history" className="flex flex-col gap-2">
      <h2 id="history" className="text-lg font-semibold">
        History
      </h2>
      {rows.length === 0 ? (
        <p className="text-muted">No audit lines for this item yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
          {rows.map((row) => (
            <li
              key={row.seq}
              className="flex flex-col gap-0.5 px-4 py-2 text-sm"
            >
              <span className="font-medium">
                #{row.seq} · {row.kind}
              </span>
              <span className="break-words text-muted">
                {utc(row.at)} · by {row.actorName ?? row.actorKind}
                {row.reason ? ` · ${row.reason}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link href={logHref} className="text-sm underline">
        Open in the audit log
      </Link>
    </section>
  );
}
