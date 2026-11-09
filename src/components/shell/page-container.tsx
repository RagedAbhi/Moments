import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const WIDTH = {
  /** 28rem. Forms. */
  narrow: "max-w-narrow",
  /** 42rem. The Hearth and a Moment. */
  feed: "max-w-feed",
  /** 64rem. */
  wide: "max-w-wide",
  /** 76rem. Photo-led screens: the Hearth and a Moment. */
  gallery: "max-w-gallery",
} as const;

/**
 * Centers content at one of three widths. Sides pad 16px on phones and 24px from 768px up, and also
 * clear the notch when the phone is turned sideways.
 */
export function PageContainer({
  width = "feed",
  children,
  className,
}: {
  width?: keyof typeof WIDTH;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]",
        "md:pl-[max(1.5rem,env(safe-area-inset-left))] md:pr-[max(1.5rem,env(safe-area-inset-right))]",
        WIDTH[width],
        className,
      )}
    >
      {children}
    </div>
  );
}
