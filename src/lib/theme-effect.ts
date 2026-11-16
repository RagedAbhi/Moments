// How the theme changes when you switch it: with the ink spreading across the screen, or the normal instant
// switch. The choice is kept on this device (spec 0015), like the theme itself.

export const THEME_EFFECT_KEY = "moments-theme-effect";
export const THEME_EFFECTS = ["ink", "normal"] as const;
export type ThemeEffect = (typeof THEME_EFFECTS)[number];

const CHANGE_EVENT = "moments-theme-effect-change";

/** A missing or invalid saved value means ink. */
export function parseThemeEffect(value: unknown): ThemeEffect {
  return value === "normal" ? "normal" : "ink";
}

export function readThemeEffect(): ThemeEffect {
  try {
    return parseThemeEffect(window.localStorage.getItem(THEME_EFFECT_KEY));
  } catch {
    return "ink"; // Storage blocked: use the default.
  }
}

export function saveThemeEffect(effect: ThemeEffect): void {
  try {
    window.localStorage.setItem(THEME_EFFECT_KEY, effect);
  } catch {
    // Storage blocked: the choice is simply not remembered.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** For `useSyncExternalStore`: tells the page when the choice changes here or in another tab. */
export function subscribeThemeEffect(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_EFFECT_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}
