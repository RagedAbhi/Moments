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

/** The loading shape of a Moment card. */
export function MomentCardSkeleton() {
  return (
    <Skeleton className="overflow-hidden rounded-lg border border-border bg-card">
      <SkeletonBlock className="aspect-[4/3] w-full rounded-none" />
      <div className="flex flex-col gap-2 p-4">
        <SkeletonBlock className="h-6 w-3/4" />
        <SkeletonBlock className="h-4 w-1/2" />
        <SkeletonBlock className="h-4 w-full" />
      </div>
    </Skeleton>
  );
}
