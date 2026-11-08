import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ImageIcon } from "./icons";

/** What a page shows when there is nothing yet: a title, a sentence, and optionally one action. */
export function EmptyState({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "flex flex-col items-center gap-3 rounded-lg border border-dashed border-border-strong px-6 py-10 text-center",
        className,
      )}
    >
      <ImageIcon className="size-8 text-muted" />
      <h2 className="text-h3">{title}</h2>
      {children ? <p className="max-w-prose text-muted">{children}</p> : null}
      {action ? <div className="pt-1">{action}</div> : null}
    </section>
  );
}
