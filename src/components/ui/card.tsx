import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** A soft rounded surface with a thin border. */
export function Card({ className, ...rest }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-card p-5 sm:p-6",
        className,
      )}
      {...rest}
    />
  );
}
