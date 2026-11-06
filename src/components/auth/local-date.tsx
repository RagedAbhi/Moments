"use client";

/** A date shown in the viewer's own locale and time zone (spec 0003, Value sourcing). */
export function LocalDate({ iso }: { iso: string }) {
  return (
    // The server renders its own locale first; the browser then corrects the text, so the mismatch is expected.
    <time dateTime={iso} suppressHydrationWarning>
      {new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
    </time>
  );
}
