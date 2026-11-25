"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadOnThisDayAction } from "@/app/actions/hearth";
import { ChevronRightIcon } from "@/components/ui/icons";
import { Photo } from "@/components/ui/photo";
import { WordsTile } from "@/components/ui/words-tile";
import type { OnThisDayItem } from "@/lib/hearth";
import { momentLabel } from "@/lib/moment-label";

/** One tile of the strip: a 4:5 thumbnail, the year and the title. Its accessible name is "title, year". */
export function OnThisDayTile({ tile }: { tile: OnThisDayItem }) {
  return (
    <li className="w-28 shrink-0">
      <Link
        href={`/moments/${tile.id}`}
        transitionTypes={["nav-forward"]}
        aria-label={`${momentLabel(tile.title, tile.eventDate)}, ${tile.year}`}
        className="group flex flex-col gap-1 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="thumb-glow relative block aspect-[4/5] overflow-hidden rounded-photo bg-raised">
          {tile.photoUrl ? (
            <Photo src={tile.photoUrl} alt="" seed={tile.id} fit="fill" />
          ) : (
            <WordsTile className="text-2xl" />
          )}
        </span>
        <span className="text-xs text-muted">{tile.year}</span>
        {tile.title.trim() !== "" ? (
          <span className="line-clamp-2 font-serif text-sm font-semibold group-hover:text-accent">
            {tile.title}
          </span>
        ) : null}
      </Link>
    </li>
  );
}

/** "one year ago", "3 years ago", from the Moment's year and this year. */
function yearsAgo(year: string, now: number): string {
  const n = Math.max(1, now - Number(year));
  return n === 1 ? "one year ago" : `${n} years ago`;
}

/** A small thumbnail for the line: the photo, or the quote tile for a Moment of only words. */
function Thumb({ tile }: { tile: OnThisDayItem }) {
  return (
    <span className="thumb-glow relative block size-10 shrink-0 overflow-hidden rounded-photo bg-raised">
      {tile.photoUrl ? (
        <Photo src={tile.photoUrl} alt="" seed={tile.id} fit="fill" />
      ) : (
        <WordsTile className="text-base" />
      )}
    </span>
  );
}

const LINE =
  "press group flex min-h-14 w-full items-center gap-3 text-left transition-colors";

/**
 * Spec 0013 AC-11, restyled for the Album opening (design test): Moments from this day in earlier years, as one
 * open line with no box. One Moment links straight to it; several show the first and open a strip of all of them.
 * It asks for them after the page shows, with the viewer's own month, day and year, because only the browser knows
 * their time zone. Nothing shows while it loads, when there are none, or when the load fails.
 */
export function OnThisDay() {
  const [tiles, setTiles] = useState<OnThisDayItem[]>([]);
  const [open, setOpen] = useState(false);
  const [thisYear, setThisYear] = useState(0);

  useEffect(() => {
    let live = true;
    const today = new Date();
    loadOnThisDayAction(
      today.getMonth() + 1,
      today.getDate(),
      today.getFullYear(),
    )
      .then((result) => {
        if (!live || result.status !== "ok") return;
        setThisYear(today.getFullYear());
        setTiles(result.tiles);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (tiles.length === 0) return null;

  const first = tiles[0]!;
  const words = (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span
        id="on-this-day-heading"
        className="glow-accent-text font-sans text-label font-semibold uppercase text-accent"
      >
        Once upon today
      </span>
      <span className="truncate font-serif text-sm font-semibold group-hover:text-accent">
        {momentLabel(first.title, first.eventDate)},{" "}
        {yearsAgo(first.year, thisYear)}
        {tiles.length > 1 ? (
          <span className="font-sans text-xs font-normal text-muted">
            {" "}
            · and {tiles.length - 1} more
          </span>
        ) : null}
      </span>
    </span>
  );

  if (tiles.length === 1) {
    return (
      <section aria-labelledby="on-this-day-heading">
        <Link
          href={`/moments/${first.id}`}
          transitionTypes={["nav-forward"]}
          className={LINE}
        >
          <Thumb tile={first} />
          {words}
          <ChevronRightIcon
            aria-hidden
            className="size-4 shrink-0 text-muted"
          />
        </Link>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="on-this-day-heading"
      className="flex flex-col gap-3"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls="on-this-day-list"
        onClick={() => setOpen((value) => !value)}
        className={LINE}
      >
        <Thumb tile={first} />
        {words}
        <ChevronRightIcon
          aria-hidden
          className={`size-4 shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`}
        />
      </button>
      {open ? (
        <ul
          id="on-this-day-list"
          className="-mx-4 flex gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1"
        >
          {tiles.map((tile) => (
            <OnThisDayTile key={tile.id} tile={tile} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
