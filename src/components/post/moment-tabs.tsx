"use client";

import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The Moment page's two tabs (spec 0018 AC-13): Echoes and Companions, each with its count. Both panels stay
 * mounted (the Echo thread keeps its state); only the chosen one shows. Echoes is first, so a link to `#echoes`
 * still lands on it.
 */
export function MomentTabs({
  echoCount,
  companionCount,
  echoes,
  companions,
}: {
  echoCount: number;
  companionCount: number;
  echoes: ReactNode;
  companions: ReactNode;
}) {
  const id = useId();
  const [tab, setTab] = useState<"echoes" | "companions">("echoes");
  const tabs = [
    { key: "echoes", label: `Echoes (${echoCount})` },
    { key: "companions", label: `Shared with (${companionCount})` },
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label="Echoes and Shared with"
        className="flex border-b border-border"
      >
        {tabs.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`${id}-${key}-tab`}
            aria-selected={tab === key}
            aria-controls={`${id}-${key}`}
            onClick={() => setTab(key)}
            className={cn(
              "press -mb-px inline-flex min-h-11 flex-1 items-center justify-center border-b-2 text-sm font-semibold transition-colors duration-(--duration-fast) ease-(--ease-soft)",
              tab === key
                ? "border-accent text-accent"
                : "border-transparent text-muted hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${id}-echoes`}
        aria-labelledby={`${id}-echoes-tab`}
        hidden={tab !== "echoes"}
      >
        {echoes}
      </div>
      <div
        role="tabpanel"
        id={`${id}-companions`}
        aria-labelledby={`${id}-companions-tab`}
        hidden={tab !== "companions"}
      >
        {companions}
      </div>
    </div>
  );
}
