import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Design test (album look): the one look for section headings on every screen (small grey capitals), so Circle,
 * Settings, Lifeline, Search and the profile read as one app. Use the class directly where a heading element does
 * not fit (a button or a link that labels a section).
 */
export const sectionLabelClass =
  "font-sans text-label font-medium uppercase text-muted";

export function SectionLabel({
  as: Tag = "h2",
  id,
  className,
  children,
}: {
  as?: "h2" | "h3" | "p" | "span";
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag id={id} className={cn(sectionLabelClass, className)}>
      {children}
    </Tag>
  );
}
