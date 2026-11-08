import { cn } from "@/lib/cn";

/** The word Moments in the serif, with a small accent dot. There is no logo file. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-baseline gap-0.5 font-serif text-2xl font-semibold tracking-tight",
        className,
      )}
    >
      Moments
      <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
    </span>
  );
}
