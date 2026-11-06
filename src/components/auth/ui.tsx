"use client";

import { useFormStatus } from "react-dom";
import type { ComponentProps, ReactNode } from "react";

// Small building blocks for the auth screens: labelled fields with their own error, and a
// submit button that shows it is busy and cannot be pressed twice.

export function Field({
  label,
  name,
  error,
  hint,
  ...input
}: { label: string; name: string; error?: string; hint?: string } & Omit<ComponentProps<"input">, "name">) {
  const id = `field-${name}`;
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="h-11 rounded-lg border border-border bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-accent aria-[invalid=true]:border-danger"
        {...input}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function SubmitButton({ children, busyLabel = "Working…", variant = "primary" }: { children: ReactNode; busyLabel?: string; variant?: "primary" | "quiet" }) {
  const { pending } = useFormStatus();
  const look =
    variant === "primary"
      ? "bg-accent text-accent-foreground hover:opacity-90"
      : "border border-border bg-card hover:bg-border/40";
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={`h-11 rounded-lg px-4 text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-wait disabled:opacity-60 ${look}`}
    >
      {pending ? busyLabel : children}
    </button>
  );
}

/** A message for the whole form. Errors are announced at once; notices politely. */
export function FormMessage({ message, ok }: { message?: string; ok?: boolean }) {
  if (!message) return null;
  return (
    <p role={ok ? "status" : "alert"} className={`rounded-lg border px-3 py-2 text-sm ${ok ? "border-success/40 text-success" : "border-danger/40 text-danger"}`}>
      {message}
    </p>
  );
}
