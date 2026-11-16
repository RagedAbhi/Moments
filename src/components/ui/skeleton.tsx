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

/** The loading shape of a Hearth post (spec 0013 AC-13): a 36px header row, a 4:3 photo and three text lines. */
export function PostSkeleton() {
  return (
    <Skeleton className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <SkeletonBlock className="size-9 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <SkeletonBlock className="h-4 w-1/3" />
          <SkeletonBlock className="h-3 w-1/4" />
        </div>
      </div>
      <SkeletonBlock className="aspect-[4/3] w-full" />
      <SkeletonBlock className="h-4 w-3/4" />
      <SkeletonBlock className="h-4 w-full" />
      <SkeletonBlock className="h-4 w-2/3" />
    </Skeleton>
  );
}
