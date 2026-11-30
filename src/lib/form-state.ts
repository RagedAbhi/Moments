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
  /** A one time link shown once (an invite link). */
  link?: string;
  /** Spec 0017: the account exists but its email is not confirmed. Drives the pending panel. */
  pending?: { username: string; maskedEmail: string };
  /** Spec 0017: the address a confirmation link was just sent to, for the "Check your email" panel. */
  sentTo?: string;
  /** Spec 0027 AC-6: the username made at sign up, shown on the "Verify your email" panel. */
  username?: string;
  /** When a link made for the Circle stops working, as an ISO date. */
  expiresAt?: string;
  /** A person found by username (Circle), and where you stand with them. */
  person?: { id: string; displayName: string };
  status?: PersonStatus;
  /** Spec 0020 AC-10: the address typed for an invite already has an account, so the form offers Add as friend. */
  hasAccount?: boolean;
  /** The page was out of date; the client refreshes it. */
  stale?: boolean;
};

export const initialFormState: FormState = {};
