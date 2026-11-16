import { formatEventDate } from "./event-date";

// Spec 0014 AC-4. A Moment may have no title (an empty string). Where visible text is not required the
// title line is left out; where a name is needed (screen reader labels, menus, dialogs) this gives one.
// Safe to import from the browser: no `server-only`.

/** The title when there is one, else "Moment from 15 June 1998" (or "June 1998", "1998"). */
export function momentLabel(title: string, eventDate: string): string {
  const trimmed = title.trim();
  return trimmed !== "" ? trimmed : `Moment from ${formatEventDate(eventDate)}`;
}
