import { cn } from "@/lib/cn";

/**
 * The one loader for a page that is still being prepared: a small amber ring that glows, centered in the space the
 * page will fill. It fades in after a short wait, so a page that arrives quickly shows nothing at all, and it
 * keeps the page from jumping because it holds the height the content will take. Screen readers hear "Loading…".
 */
export function PageLoader({
  label = "Loading…",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "page-loader flex min-h-[60vh] items-center justify-center",
        className,
      )}
    >
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="loader-orb" />
    </div>
  );
}
