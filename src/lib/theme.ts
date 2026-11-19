// The theme cookie and the script that applies it before first paint (spec 0004, Theme mechanics; spec 0018 AC-6).
// The cookie is read in the browser, not on the server, so pages can still be prepared ahead of time.
// The inline script below and the `ThemeToggle` both know these names, so they live together here.

export const THEME_COOKIE = "moments-theme";
export const THEME_MAX_AGE = 60 * 60 * 24 * 365; // one year, in seconds
/** What the page can look like: the two resolved themes. `data-theme` always holds one of these. */
export const THEMES = ["dark", "light"] as const;
export type Theme = (typeof THEMES)[number];

/** What a person chooses: a theme, or to follow the device (`system`, "Use device setting"). */
export const THEME_PREFERENCES = ["light", "dark", "system"] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

/** Colors for the browser chrome (address bar). These mirror `--background` in globals.css. */
export const THEME_COLORS: Record<Theme, string> = {
  dark: "#121212",
  light: "#f0f0f0",
};

/** Reads a resolved theme (for example from `data-theme`). A missing or invalid value means dark. */
export function parseTheme(value: unknown): Theme {
  return value === "light" ? "light" : "dark";
}

/** A missing or invalid saved choice means `system`; `light` and `dark` are kept. */
export function parsePreference(value: unknown): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

/** The theme to show for a choice. Only `system` looks at the device. */
export function resolve(
  preference: ThemePreference,
  deviceIsDark: boolean,
): Theme {
  if (preference === "system") return deviceIsDark ? "dark" : "light";
  return preference;
}

/** Reads the saved choice out of a `document.cookie` string. */
export function preferenceFromCookie(cookie: string): ThemePreference {
  const match = cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]*)`));
  return parsePreference(match?.[1]);
}

/**
 * Runs in <head> before the page paints. It always sets `data-theme` to the resolved `light` or `dark`.
 * With no script the page is dark (the CSS default). It makes its own theme-color tag rather than depend on
 * Next's streamed viewport tags. The installed app always gets the dark color, so its desktop title bar and
 * the iPhone status bar match (spec 0008).
 */
export const themeScript = `(function(){try{
var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);
var pref=m&&(m[1]==="light"||m[1]==="dark")?m[1]:"system";
var dark=true;
if(pref==="light")dark=false;
else if(pref==="system"){try{dark=!!(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);}catch(e){}}
var colors=${JSON.stringify(THEME_COLORS)};
var root=document.documentElement;
root.setAttribute("data-theme",dark?"dark":"light");
var meta=document.querySelector('meta[name="theme-color"][data-moments]');
if(!meta){meta=document.createElement("meta");meta.setAttribute("name","theme-color");meta.setAttribute("data-moments","");document.head.appendChild(meta);}
var standalone=typeof window!=="undefined"&&(!!(window.matchMedia&&window.matchMedia("(display-mode: standalone)").matches)||(typeof navigator!=="undefined"&&navigator.standalone===true));
meta.setAttribute("content",!dark&&!standalone?colors.light:colors.dark);
}catch(e){}})();`;
