import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** One gray shape that shimmers. Put these inside a `Skeleton`. */
export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-sm", className)} />;
}

/**
 * A loading placeholder. The shapes are hidden from screen readers; the container says it is busy
 * and carries the one spoken word, "Loading…". With no children it is a single block.
 */
export function Skeleton({
  children,
  className,
  label = "Loading…",
}: {
  children?: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <div aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="contents">
        {children ?? <SkeletonBlock className="h-5 w-full" />}
      </div>
    </div>
  );
}
