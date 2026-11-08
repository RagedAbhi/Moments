"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import { Button, type ButtonVariant } from "./button";

/** A submit button that shows it is busy and cannot be pressed twice while its form is sending. */
export function SubmitButton({
  children,
  busyLabel = "Working…",
  variant = "primary",
  className,
}: {
  children: ReactNode;
  busyLabel?: string;
  variant?: ButtonVariant;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant={variant}
      busy={pending}
      className={className}
    >
      {pending ? busyLabel : children}
    </Button>
  );
}
