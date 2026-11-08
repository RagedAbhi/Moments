import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AlertIcon } from "./icons";

/**
 * An upload in progress: the file name, a percent, and a bar. On failure it shows a message instead
 * (announced at once) with a slot for a retry button.
 */
export function ProgressBar({
  fileName,
  percent,
  error,
  retry,
  className,
}: {
  fileName: string;
  percent: number;
  error?: string;
  retry?: ReactNode;
  className?: string;
}) {
  if (error) {
    return (
      <div
        role="alert"
        className={cn(
          "flex items-start gap-3 rounded-md border border-danger bg-card px-3 py-2.5 text-sm",
          className,
        )}
      >
        <AlertIcon className="mt-0.5 size-5 shrink-0 text-danger" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{fileName}</p>
          <p>{error}</p>
        </div>
        {retry ? <div className="shrink-0">{retry}</div> : null}
      </div>
    );
  }
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-medium">{fileName}</span>
        <span className="shrink-0 text-muted">{value}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={fileName}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className="h-2 overflow-hidden rounded-full bg-border"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-(--duration-base) ease-(--ease-soft)"
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}
