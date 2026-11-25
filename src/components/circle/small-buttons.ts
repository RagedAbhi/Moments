// Design test (album look): the quiet buttons inside Circle rows, so they match the small controls elsewhere
// (Edit, Clear, Done). A filled pill for the one action that moves things forward, plain text for the rest.

/** Accept, Add as friend. */
export const SMALL_FILLED =
  "press inline-flex min-h-8 items-center justify-center rounded-full bg-accent px-3.5 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60";

/** Decline, Cancel. */
export const SMALL_TEXT =
  "press inline-flex min-h-8 items-center justify-center px-2 text-xs font-medium text-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60";

/** A person in a Circle list: picture, name and username. */
export const ROW_NAME = "block truncate text-sm font-medium";
export const ROW_SUB = "block truncate text-xs text-muted";
