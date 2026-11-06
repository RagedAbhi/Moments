import type { LinkReason } from "@/lib/messages";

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
};

export const initialFormState: FormState = {};
