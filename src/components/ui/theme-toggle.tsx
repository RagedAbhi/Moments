"use client";

import { startTransition, useSyncExternalStore } from "react";
import { setTheme } from "@/app/actions/theme";
import { cn } from "@/lib/cn";
import { changeThemeWithInk, originOf } from "@/lib/ink-transition";
import { readThemeEffect } from "@/lib/theme-effect";
import {
  THEME_COLORS,
  THEME_COOKIE,
  THEME_MAX_AGE,
  parseTheme,
  preferenceFromCookie,
  resolve,
  type Theme,
  type ThemePreference,
} from "@/lib/theme";
import { MoonIcon, PhoneIcon, SunIcon } from "./icons";

// The resolved theme lives on <html data-theme>; the saved choice (light, dark or system) lives in the cookie.
// The server snapshots are dark and system, which is what the page is before the inline script says otherwise.

const PREFERENCE_EVENT = "moments-theme-preference";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  window.addEventListener(PREFERENCE_EVENT, onChange);
  return () => {
    observer.disconnect();
    window.removeEventListener(PREFERENCE_EVENT, onChange);
  };
}

const getSnapshot = (): Theme =>
  parseTheme(document.documentElement.getAttribute("data-theme"));
const getServerSnapshot = (): Theme => "dark";
const getPreferenceSnapshot = (): ThemePreference =>
  preferenceFromCookie(document.cookie);
const getServerPreference = (): ThemePreference => "system";

/**
 * Changes the theme choice. Pass the control that was pressed and, when the Ink effect is chosen in Settings,
 * the change plays as ink spreading from it, but only when the resolved theme really changes (pressing Light
 * on a light device plays nothing). Without a control, with the Normal effect, or when motion is reduced, it
 * switches at once.
 */
export function applyTheme(
  preference: ThemePreference,
  source?: Element | null,
) {
  const deviceIsDark = window.matchMedia(
    "(prefers-color-scheme: dark)",
  ).matches;
  const theme = resolve(preference, deviceIsDark);
  const changing =
    parseTheme(document.documentElement.getAttribute("data-theme")) !== theme;
  changeThemeWithInk(
    () => {
      document.documentElement.setAttribute("data-theme", theme);
      document
        .querySelector('meta[name="theme-color"][data-moments]')
        ?.setAttribute("content", THEME_COLORS[theme]);
      try {
        document.cookie = `${THEME_COOKIE}=${preference}; path=/; max-age=${THEME_MAX_AGE}; samesite=lax`;
      } catch {
        // Cookies blocked: the page still changes, the choice is just not remembered.
      }
      window.dispatchEvent(new Event(PREFERENCE_EVENT));
    },
    changing && source && readThemeEffect() === "ink"
      ? originOf(source)
      : undefined,
  );
  // The server cookie is the one that lasts a year on Safari.
  const data = new FormData();
  data.set("theme", preference);
  startTransition(() => {
    void setTheme(data);
  });
}

export const PREFERENCE_OPTIONS: Array<{
  preference: ThemePreference;
  label: string;
  Icon: typeof SunIcon;
}> = [
  { preference: "light", label: "Light", Icon: SunIcon },
  { preference: "dark", label: "Dark", Icon: MoonIcon },
  { preference: "system", label: "Use device setting", Icon: PhoneIcon },
];

/** The theme on <html> right now, for parts that show it. */
export function useCurrentTheme(): Theme {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** The saved choice: light, dark or system. */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(
    subscribe,
    getPreferenceSnapshot,
    getServerPreference,
  );
}

export function ThemeToggle({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const current = useThemePreference();
  return (
    <div
      role="group"
      aria-label="Theme"
      className={cn(
        "inline-flex rounded-md border border-border-strong bg-card p-0.5",
        className,
      )}
    >
      {PREFERENCE_OPTIONS.map(({ preference, label, Icon }) => (
        <button
          key={preference}
          type="button"
          aria-pressed={current === preference}
          onClick={(event) => applyTheme(preference, event.currentTarget)}
          className={cn(
            "inline-flex min-h-11 items-center justify-center gap-2 rounded-sm px-3 text-sm font-medium",
            "transition-colors duration-(--duration-fast) ease-(--ease-soft)",
            compact ? "min-w-11" : "min-w-24",
            current === preference
              ? "bg-accent text-accent-foreground"
              : "text-foreground hover:bg-border",
          )}
        >
          <Icon className="size-4" />
          {compact ? <span className="sr-only">{label}</span> : label}
        </button>
      ))}
    </div>
  );
}

/**
 * The one button in the top bar (there on a phone too): it shows the theme you would switch to and
 * switches to it when pressed. The choice of effect lives in Settings.
 */
export function ThemeSwitch({ className }: { className?: string }) {
  const current = useThemePreference();
  // Cycles Light, Dark, Use device setting.
  const next: ThemePreference =
    current === "light" ? "dark" : current === "dark" ? "system" : "light";
  const Icon = PREFERENCE_OPTIONS.find((o) => o.preference === next)!.Icon;
  const name = next === "system" ? "device" : next;
  return (
    <button
      type="button"
      aria-label={`Switch to ${name} theme`}
      onClick={(event) => applyTheme(next, event.currentTarget)}
      className={cn(
        "press inline-flex size-11 items-center justify-center rounded-full text-foreground",
        "transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:bg-raised",
        className,
      )}
    >
      <Icon className="size-5" />
    </button>
  );
}
