import { cn } from "@/lib/cn";

/**
 * Design test (album look): stands in for a photo when a Moment is only words. A large serif opening quote on the
 * soft accent tint says "a written memory" at a glance, and keeps lists lined up where a photo would sit.
 */
export function WordsTile({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-full items-center justify-center rounded-photo bg-accent-soft font-serif leading-none text-accent",
        className,
      )}
    >
      <span className="translate-y-[18%] text-[2.25em]">“</span>
    </span>
  );
}
