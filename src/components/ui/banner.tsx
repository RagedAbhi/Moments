import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AlertIcon, CheckCircleIcon, InfoIcon } from "./icons";

export type BannerTone = "success" | "danger" | "info";

const TONES = {
  success: {
    border: "border-success",
    icon: "text-success",
    Icon: CheckCircleIcon,
  },
  danger: { border: "border-danger", icon: "text-danger", Icon: AlertIcon },
  info: { border: "border-accent", icon: "text-accent", Icon: InfoIcon },
} as const;

/**
 * A message with an icon and words, so meaning never rests on color alone. Danger is announced at once
 * (`role="alert"`); the others politely (`role="status"`). Renders nothing without a message.
 */
export function Banner({
  tone = "info",
  children,
  action,
  className,
}: {
  tone?: BannerTone;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  if (!children) return null;
  const { border, icon, Icon } = TONES[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-md border bg-card px-3 py-2.5 text-sm text-foreground",
        border,
        className,
      )}
    >
      <Icon className={cn("mt-0.5 size-5 shrink-0", icon)} />
      <div className="min-w-0 flex-1">{children}</div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
