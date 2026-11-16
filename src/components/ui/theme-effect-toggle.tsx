"use client";

import { useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import {
  readThemeEffect,
  saveThemeEffect,
  subscribeThemeEffect,
  type ThemeEffect,
} from "@/lib/theme-effect";

const OPTIONS: Array<{ effect: ThemeEffect; label: string }> = [
  { effect: "ink", label: "Ink" },
  { effect: "normal", label: "Normal" },
];

const getServerSnapshot = (): ThemeEffect => "ink";

/** Settings choice: ink spreading across the screen, or the normal instant switch (spec 0015). */
export function ThemeEffectToggle({ className }: { className?: string }) {
  const current = useSyncExternalStore(
    subscribeThemeEffect,
    readThemeEffect,
    getServerSnapshot,
  );
  return (
    <div
      role="group"
      aria-label="Theme change effect"
      className={cn(
        "inline-flex rounded-md bg-raised p-0.5",
        className,
      )}
    >
      {OPTIONS.map(({ effect, label }) => (
        <button
          key={effect}
          type="button"
          aria-pressed={current === effect}
          onClick={() => saveThemeEffect(effect)}
          className={cn(
            "inline-flex min-h-11 min-w-24 items-center justify-center rounded-sm px-3 text-sm font-medium",
            "transition-colors duration-(--duration-fast) ease-(--ease-soft)",
            current === effect
              ? "bg-accent text-accent-foreground"
              : "text-foreground hover:bg-border",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
