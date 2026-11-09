"use client";

/**
 * A date shown in the viewer's own locale and time zone (spec 0003, Value sourcing).
 * With `time` it also shows the time of day, like "9 Nov 2026, 6:30 pm" (spec 0009 AC-1).
 */
export function LocalDate({
  iso,
  time = false,
}: {
  iso: string;
  time?: boolean;
}) {
  const date = new Date(iso);
  const text = time
    ? date.toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : date.toLocaleDateString(undefined, {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
  return (
    // The server renders its own locale first; the browser then corrects the text, so the mismatch is expected.
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}
