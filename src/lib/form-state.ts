import type { LinkReason } from "@/lib/messages";

/** Where you stand with someone you looked up or were invited by. `self` is your own username. */
export type PersonStatus = "none" | "sent" | "received" | "accepted" | "self";

/** What every auth Server Action returns to its form (via `useActionState`). */
export type FormState = {
  /** Messages tied to a field name, shown next to that field. */
  errors?: Record<string, string>;
  /** A message for the whole form: an error, or a notice when `ok` is set. */
  message?: string;
  ok?: boolean;
  /** Values to put back in the fields after an error. Never a password. */
  values?: Record<string, string>;
  /** A used, expired or invalid link. */
  linkReason?: LinkReason;
  /** A reset link made for a friend, shown once. */
  link?: string;
  /** When a link made for the Circle stops working, as an ISO date. */
  expiresAt?: string;
  /** A person found by username (Circle), and where you stand with them. */
  person?: { id: string; displayName: string };
  status?: PersonStatus;
  /** The page was out of date; the client refreshes it. */
  stale?: boolean;
};

export const initialFormState: FormState = {};
