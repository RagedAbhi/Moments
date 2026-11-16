// Spec 0013 AC-10: the headings that group the Hearth by when a Moment was shared. It runs in the browser,
// because only the browser knows the viewer's time zone. `now` is passed in so it can be tested.

const DAY = 24 * 60 * 60 * 1000;

/** Local midnight of the day a date falls in, counted as whole days (safe across clock changes). */
function dayNumber(date: Date): number {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY);
}

const MONTHS = [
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
];

/**
 * Today, Yesterday, This week (2 to 6 local days ago), then one label per month: "October" in the current
 * year, "October 2025" in an earlier one. A time slightly in the future counts as Today.
 */
export function groupLabel(sharedAt: Date | string, now: Date): string {
  const shared = new Date(sharedAt);
  const gap = dayNumber(now) - dayNumber(shared);
  if (gap <= 0) return "Today";
  if (gap === 1) return "Yesterday";
  if (gap <= 6) return "This week";
  const month = MONTHS[shared.getMonth()];
  return shared.getFullYear() === now.getFullYear() ? month : `${month} ${shared.getFullYear()}`;
}
