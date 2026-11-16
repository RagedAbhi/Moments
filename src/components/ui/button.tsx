import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { SpinnerIcon } from "./icons";

export type ButtonVariant = "primary" | "quiet" | "ghost" | "danger";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-foreground enabled:hover:bg-accent-hover",
  quiet:
    "border border-border-strong bg-card text-foreground enabled:hover:bg-raised",
  ghost: "bg-transparent text-foreground enabled:hover:bg-raised",
  danger: "bg-danger text-danger-foreground enabled:hover:brightness-110",
};

/** The class list for a button look. Also used for links that should look like buttons. */
export function buttonClass(
  variant: ButtonVariant = "primary",
  iconOnly = false,
  className?: string,
) {
  return cn(
    "press inline-flex min-h-11 items-center justify-center gap-2 rounded-md font-medium",
    "transition-colors duration-(--duration-fast) ease-(--ease-soft)",
    "disabled:cursor-not-allowed disabled:border-transparent disabled:bg-border disabled:text-muted",
    "aria-busy:cursor-wait",
    iconOnly ? "size-11 shrink-0" : "px-4",
    VARIANTS[variant],
    className,
  );
}

export type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  /** Square 44px button holding only an icon. It must carry an `aria-label`. */
  iconOnly?: boolean;
  /** Shows a spinner and blocks presses while work is in progress. */
  busy?: boolean;
};

export function Button({
  variant = "primary",
  iconOnly = false,
  busy = false,
  type = "button",
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={buttonClass(variant, iconOnly, className)}
      {...rest}
    >
      {busy ? <SpinnerIcon className="size-4" /> : null}
      {children}
    </button>
  );
}
