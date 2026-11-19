"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadOnThisDayAction } from "@/app/actions/hearth";
import { ChevronRightIcon, ClockIcon } from "@/components/ui/icons";
import { Photo, PhotoPlaceholder } from "@/components/ui/photo";
import type { OnThisDayItem } from "@/lib/hearth";
import { momentLabel } from "@/lib/moment-label";

/** One tile of the strip: a 4:5 thumbnail, the year and the title. Its accessible name is "title, year". */
export function OnThisDayTile({ tile }: { tile: OnThisDayItem }) {
  return (
    <li className="w-28 shrink-0">
      <Link
        href={`/moments/${tile.id}`}
        aria-label={`${momentLabel(tile.title, tile.eventDate)}, ${tile.year}`}
        className="group flex flex-col gap-1 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="relative block aspect-[4/5] overflow-hidden rounded-md bg-border">
          {tile.photoUrl ? (
            <Photo src={tile.photoUrl} alt="" seed={tile.id} fit="fill" />
          ) : (
            <PhotoPlaceholder seed={tile.id} className="size-full" />
          )}
        </span>
        <span className="text-sm text-muted">{tile.year}</span>
        {tile.title.trim() !== "" ? (
          <span className="line-clamp-2 text-sm font-medium">{tile.title}</span>
        ) : null}
      </Link>
    </li>
  );
}

/**
 * Spec 0013 AC-11: Moments from this day in earlier years. It asks for them after the page shows, with the
 * viewer's own month, day and year, because only the browser knows their time zone. Nothing shows while it loads,
 * when there are none, or when the load fails, so it can never get in the way of the feed.
 */
export function OnThisDay() {
  const [tiles, setTiles] = useState<OnThisDayItem[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    const today = new Date();
    loadOnThisDayAction(
      today.getMonth() + 1,
      today.getDate(),
      today.getFullYear(),
    )
      .then((result) => {
        if (live && result.status === "ok") setTiles(result.tiles);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (tiles.length === 0) return null;

  // Tiles only arrive after the browser has loaded them, so the viewer's own date is safe to read here.
  const dateText = new Date().toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  const thumbs = tiles.slice(0, 2);

  return (
    <section
      aria-labelledby="on-this-day-heading"
      className="rounded-2xl border border-border bg-card"
    >
      <h2 id="on-this-day-heading" className="font-sans text-base">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="on-this-day-list"
          onClick={() => setOpen((value) => !value)}
          className="press flex min-h-16 w-full items-center gap-3 rounded-2xl p-3 text-left"
        >
          <span
            aria-hidden
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent"
          >
            <ClockIcon className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">
              On this day{" "}
              <span className="font-normal text-muted">· {dateText}</span>
            </span>
            <span className="block text-sm font-normal text-muted">
              {tiles.length === 1 ? "1 moment" : `${tiles.length} moments`} from
              past years
            </span>
          </span>
          <span aria-hidden className="flex shrink-0 -space-x-2">
            {thumbs.map((tile) => (
              <span
                key={tile.id}
                className="relative block size-10 overflow-hidden rounded-lg border-2 border-card bg-border"
              >
                {tile.photoUrl ? (
                  <Photo src={tile.photoUrl} alt="" seed={tile.id} fit="fill" />
                ) : (
                  <PhotoPlaceholder seed={tile.id} className="size-full" />
                )}
              </span>
            ))}
          </span>
          <ChevronRightIcon
            aria-hidden
            className={`size-5 shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`}
          />
        </button>
      </h2>
      {open ? (
        <ul
          id="on-this-day-list"
          className="flex gap-3 overflow-x-auto overscroll-x-contain px-3 pb-3"
        >
          {tiles.map((tile) => (
            <OnThisDayTile key={tile.id} tile={tile} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
