"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadOnThisDayAction } from "@/app/actions/hearth";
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
        {tile.title.trim() !== "" ? <span className="line-clamp-2 text-sm font-medium">{tile.title}</span> : null}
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

  useEffect(() => {
    let live = true;
    const today = new Date();
    loadOnThisDayAction(today.getMonth() + 1, today.getDate(), today.getFullYear())
      .then((result) => {
        if (live && result.status === "ok") setTiles(result.tiles);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (tiles.length === 0) return null;

  return (
    <section aria-labelledby="on-this-day-heading" className="flex flex-col gap-3">
      <h2 id="on-this-day-heading" className="text-h3">
        On this day
      </h2>
      <ul className="-mx-4 flex gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 sm:mx-0 sm:px-0">
        {tiles.map((tile) => (
          <OnThisDayTile key={tile.id} tile={tile} />
        ))}
      </ul>
    </section>
  );
}
