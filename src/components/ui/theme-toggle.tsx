"use client";

import { startTransition, useSyncExternalStore } from "react";
import { setTheme } from "@/app/actions/theme";
import { cn } from "@/lib/cn";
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

function apply(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
  document
    .querySelector('meta[name="theme-color"][data-moments]')
    ?.setAttribute("content", THEME_COLORS[theme]);
  try {
    document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${THEME_MAX_AGE}; samesite=lax`;
  } catch {
    // Cookies blocked: the page still changes, the choice is just not remembered.
  }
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
          onClick={() => apply(theme)}
          className={cn(
            "inline-flex min-h-11 items-center justify-center gap-2 rounded-sm px-3 text-sm font-semibold",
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
