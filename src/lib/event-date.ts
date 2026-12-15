// Date helpers for a Moment's event date (spec 0006). No timezone is involved anywhere here:
// a Moment's date is plain text (`1998`, `1998-06` or `1998-06-15`) and is cut apart as text.
// Safe to import from the browser: no `server-only`.

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const YEAR_MIN = 1850;
export const YEAR_MAX = 2100;
export const YEAR_MESSAGE = `Enter a year from ${YEAR_MIN} to ${YEAR_MAX}.`;

/** What the three controls hold. Month and day are `""` when not chosen, otherwise `"1"` to `"12"` / `"1"` to `"31"`. */
export type DateParts = { year: string; month: string; day: string };

/** Day 0 of the next month is the last day of this one. Date.UTC handles leap years. */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The year as a number when it is a whole number in range, else null. */
export function parseYear(year: string): number | null {
  if (!/^\d{4}$/.test(year.trim())) return null;
  const n = Number(year.trim());
  return n >= YEAR_MIN && n <= YEAR_MAX ? n : null;
}

/**
 * When the year or month changes, a day that no longer exists is cleared (31 then February), and a
 * day with no month is cleared too.
 */
export function normalizeParts(parts: DateParts): DateParts {
  if (parts.month === "" || parts.day === "")
    return parts.month === "" ? { ...parts, day: "" } : parts;
  const year = parseYear(parts.year);
  // Without a usable year, leap years cannot be told apart, so only days every year has are kept (up to 28 for February).
  const last = daysInMonth(year ?? 2001, Number(parts.month));
  return Number(parts.day) > last ? { ...parts, day: "" } : parts;
}

/** `YYYY`, `YYYY-MM` or `YYYY-MM-DD`, or null while the year is not valid. */
export function toEventDate(parts: DateParts): string | null {
  const year = parseYear(parts.year);
  if (year === null) return null;
  const pad = (n: string) => n.padStart(2, "0");
  if (parts.month === "") return String(year);
  if (parts.day === "") return `${year}-${pad(parts.month)}`;
  return `${year}-${pad(parts.month)}-${pad(parts.day)}`;
}

/** Splits `YYYY`, `YYYY-MM` or `YYYY-MM-DD` back into unpadded parts for `MomentDateField`. */
export function toDateParts(eventDate: string): DateParts {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(eventDate);
  if (!match) return { year: "", month: "", day: "" };
  return {
    year: match[1],
    month: match[2] ? String(Number(match[2])) : "",
    day: match[3] ? String(Number(match[3])) : "",
  };
}

/** `1998`, `June 1998` or `15 June 1998`, cut from the stored text. Anything unexpected is returned as it is. */
export function formatEventDate(eventDate: string): string {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(eventDate);
  if (!match) return eventDate;
  const [, year, month, day] = match;
  const name = month ? MONTHS[Number(month) - 1] : undefined;
  if (!name) return year;
  return day ? `${Number(day)} ${name} ${year}` : `${name} ${year}`;
}

/** Spec 0014 AC-14: what a partial date will save, in words. Null for a full date or no date. */
export function precisionNote(eventDate: string | null): string | null {
  if (eventDate === null) return null;
  if (/^\d{4}$/.test(eventDate)) return "Year only. No month or day is saved.";
  if (/^\d{4}-\d{2}$/.test(eventDate)) return "Month only. No day is saved.";
  return null;
}
