import Link from "next/link";
import { cn } from "@/lib/cn";

export type ProfileTab = { key: string; label: string };

/** Spec 0016 AC-5, AC-11. Tabs are plain links with `?tab=`, so a refresh or a shared link keeps the tab. */
export function ProfileTabs({
  tabs,
  active,
  basePath,
}: {
  tabs: ProfileTab[];
  active: string;
  basePath: string;
}) {
  return (
    <nav aria-label="Moments" className="flex border-b border-border">
      {tabs.map((tab) => {
        const current = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={`${basePath}?tab=${tab.key}`}
            replace
            scroll={false}
            aria-current={current ? "page" : undefined}
            className={cn(
              "press -mb-px inline-flex min-h-11 flex-1 items-center justify-center border-b-2 font-sans text-label font-medium uppercase transition-colors duration-(--duration-fast) ease-(--ease-soft)",
              current
                ? "border-foreground text-foreground"
                : "border-transparent text-muted hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** The tab named by `?tab=`; anything else falls back to the first tab. */
export function pickTab(
  tabs: ProfileTab[],
  raw: string | string[] | undefined,
): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return tabs.find((t) => t.key === value)?.key ?? tabs[0]!.key;
}
