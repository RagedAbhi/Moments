// The theme cookie and the script that applies it before first paint (spec 0004, Theme mechanics).
// The cookie is read in the browser, not on the server, so pages can still be prepared ahead of time.
// The inline script below and the `ThemeToggle` both know these names, so they live together here.

export const THEME_COOKIE = "moments-theme";
export const THEME_MAX_AGE = 60 * 60 * 24 * 365; // one year, in seconds
export const THEMES = ["dark", "light"] as const;
export type Theme = (typeof THEMES)[number];

/** Colors for the browser chrome (address bar). These mirror `--background` in globals.css. */
export const THEME_COLORS: Record<Theme, string> = {
  dark: "#1a1410",
  light: "#faf6f0",
};

/** A missing or invalid saved value means dark. */
export function parseTheme(value: unknown): Theme {
  return value === "light" ? "light" : "dark";
}

/**
 * Runs in <head> before the page paints. Dark is the CSS default, so only `light` changes anything.
 * It makes its own theme-color tag rather than depend on Next's streamed viewport tags.
 * The installed app always gets the dark color, so its desktop title bar and the iPhone status bar match (spec 0008).
 */
export const themeScript = `(function(){try{
var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);
var light=!!m&&m[1]==="light";
var colors=${JSON.stringify(THEME_COLORS)};
var root=document.documentElement;
if(light)root.setAttribute("data-theme","light");
var meta=document.querySelector('meta[name="theme-color"][data-moments]');
if(!meta){meta=document.createElement("meta");meta.setAttribute("name","theme-color");meta.setAttribute("data-moments","");document.head.appendChild(meta);}
var standalone=typeof window!=="undefined"&&(!!(window.matchMedia&&window.matchMedia("(display-mode: standalone)").matches)||(typeof navigator!=="undefined"&&navigator.standalone===true));
meta.setAttribute("content",light&&!standalone?colors.light:colors.dark);
}catch(e){}})();`;
