"use client";

import { CheckIcon } from "@/components/ui/icons";
import {
  PREFERENCE_OPTIONS,
  applyTheme,
  useThemePreference,
} from "@/components/ui/theme-toggle";
import { cn } from "@/lib/cn";
import type { ThemePreference } from "@/lib/theme";

const LINES: Record<ThemePreference, string> = {
  light: "Light",
  dark: "Dark",
  system: "Use device setting",
};

/** The Appearance row's second line on the Settings list: the saved choice. */
export function AppearanceLine() {
  return <>{LINES[useThemePreference()]}</>;
}

const DETAIL: Record<ThemePreference, string> = {
  light: "Soft, warm and familiar",
  dark: "Easy on the eyes, always",
  system: "Follow your system appearance",
};

/** Two small preview cards drawn from the tokens of each theme. Pressing one switches to that theme (spec 0018 AC-18). */
function Preview({
  theme,
  selected,
}: {
  theme: "light" | "dark";
  selected: boolean;
}) {
  return (
    <button
      type="button"
      data-theme={theme}
      aria-label={`Switch to ${theme} theme`}
      aria-pressed={selected}
      onClick={(event) => applyTheme(theme, event.currentTarget)}
      className={cn(
        "press flex flex-1 flex-col gap-2 rounded-lg border bg-background p-3 text-left text-foreground",
        selected ? "border-accent ring-2 ring-accent" : "border-border-strong",
      )}
    >
      <span aria-hidden className="h-2 w-1/2 rounded-full bg-foreground" />
      <span aria-hidden className="h-14 rounded-md bg-card" />
      <span aria-hidden className="h-1.5 w-3/4 rounded-full bg-border-strong" />
      <span aria-hidden className="h-5 w-2/5 rounded-full bg-accent" />
    </button>
  );
}

/** Light, Dark and Use device setting as a labelled radio group (spec 0018 AC-18, AC-22). */
export function AppearanceChoices() {
  const current = useThemePreference();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex gap-3">
        <Preview theme="light" selected={current === "light"} />
        <Preview theme="dark" selected={current === "dark"} />
      </div>
      <div
        role="radiogroup"
        aria-label="Choose your mood"
        className="flex flex-col gap-2"
      >
        <h2 className="font-sans text-label font-medium uppercase text-muted">
          Choose your mood
        </h2>
        {PREFERENCE_OPTIONS.map(({ preference, label, Icon }) => {
          const selected = current === preference;
          return (
            <button
              key={preference}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={(event) => applyTheme(preference, event.currentTarget)}
              className={cn(
                "press flex min-h-14 items-center gap-3 rounded-control border bg-card px-4 text-left",
                selected ? "border-accent" : "border-border",
              )}
            >
              <Icon className="size-5 shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{label}</span>
                <span className="block text-sm text-muted">
                  {DETAIL[preference]}
                </span>
              </span>
              <span
                aria-hidden
                className={cn(
                  "inline-flex size-6 items-center justify-center rounded-full border",
                  selected
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border-strong",
                )}
              >
                {selected ? <CheckIcon className="size-4" /> : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
