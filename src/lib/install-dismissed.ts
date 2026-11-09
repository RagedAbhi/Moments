// Remembers, on this device only, that the person pressed "Not now" on the Hearth install banner (spec 0008 AC-6).
// Browser storage can be blocked, so every read and write is guarded, and a blocked store means the banner stays hidden.

export const INSTALL_DISMISSED_KEY = "moments-install-dismissed";

/** `blocked` is also what the server render sees, so the banner is never part of the server markup. */
export type DismissedState = "yes" | "no" | "blocked";

const listeners = new Set<() => void>();

export function readDismissed(): DismissedState {
  try {
    return window.localStorage.getItem(INSTALL_DISMISSED_KEY) === "1"
      ? "yes"
      : "no";
  } catch {
    return "blocked";
  }
}

export function writeDismissed() {
  try {
    window.localStorage.setItem(INSTALL_DISMISSED_KEY, "1");
  } catch {
    // Nothing to remember it in; the banner will hide itself for this visit only.
  }
  for (const listener of listeners) listener();
}

export function subscribeDismissed(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
