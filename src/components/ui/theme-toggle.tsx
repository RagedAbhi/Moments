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
  type Theme,
} from "@/lib/theme";
import { MoonIcon, SunIcon } from "./icons";

// The theme lives on <html data-theme>, so this reads it from there. The server snapshot is dark,
// which is what the page is before the inline script says otherwise.

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

const getSnapshot = (): Theme =>
  parseTheme(document.documentElement.getAttribute("data-theme"));
const getServerSnapshot = (): Theme => "dark";

/**
 * Changes the theme. Pass the control that was pressed and, when the Ink effect is chosen in Settings, the
 * change plays as ink spreading from it. Without a control, with the Normal effect, or when motion is
 * reduced, it switches at once.
 */
export function applyTheme(theme: Theme, source?: Element | null) {
  const changing =
    parseTheme(document.documentElement.getAttribute("data-theme")) !== theme;
  changeThemeWithInk(
    () => {
      document.documentElement.setAttribute("data-theme", theme);
      document
        .querySelector('meta[name="theme-color"][data-moments]')
        ?.setAttribute("content", THEME_COLORS[theme]);
      try {
        document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${THEME_MAX_AGE}; samesite=lax`;
      } catch {
        // Cookies blocked: the page still changes, the choice is just not remembered.
      }
    },
    changing && source && readThemeEffect() === "ink"
      ? originOf(source)
      : undefined,
  );
  // The server cookie is the one that lasts a year on Safari.
  const data = new FormData();
  data.set("theme", theme);
  startTransition(() => {
    void setTheme(data);
  });
}

const OPTIONS: Array<{ theme: Theme; label: string; Icon: typeof SunIcon }> = [
  { theme: "dark", label: "Dark", Icon: MoonIcon },
  { theme: "light", label: "Light", Icon: SunIcon },
];

/** The theme on <html> right now, for parts that show it. */
export function useCurrentTheme(): Theme {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function ThemeToggle({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const current = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
  return (
    <div
      role="group"
      aria-label="Theme"
      className={cn(
        "inline-flex rounded-md border border-border-strong bg-card p-0.5",
        className,
      )}
    >
      {OPTIONS.map(({ theme, label, Icon }) => (
        <button
          key={theme}
          type="button"
          aria-pressed={current === theme}
          onClick={(event) => applyTheme(theme, event.currentTarget)}
          className={cn(
            "inline-flex min-h-11 items-center justify-center gap-2 rounded-sm px-3 text-sm font-medium",
            "transition-colors duration-(--duration-fast) ease-(--ease-soft)",
            compact ? "min-w-11" : "min-w-24",
            current === theme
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
  const current = useCurrentTheme();
  const next: Theme = current === "dark" ? "light" : "dark";
  const Icon = next === "light" ? SunIcon : MoonIcon;
  return (
    <button
      type="button"
      aria-label={`Switch to ${next} theme`}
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
