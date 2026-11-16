import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AlertIcon } from "./icons";

// Labelled inputs. Label, hint and error are wired with aria-describedby, and an error always
// shows an icon and words, never only a red border.

type FieldShellProps = {
  label: string;
  name: string;
  error?: string;
  hint?: string;
};

const CONTROL =
  "w-full rounded-md border border-border-strong bg-card px-3 text-base text-foreground placeholder:text-muted " +
  "transition-shadow duration-(--duration-fast) ease-(--ease-soft) focus-visible:border-accent " +
  "read-only:bg-background disabled:cursor-not-allowed disabled:border-border disabled:bg-border disabled:text-muted " +
  "aria-[invalid=true]:border-danger";

/**
 * Spec 0014 AC-13: the lighter look the composer uses. A filled surface, no outer border, one line at the
 * bottom in the strong border token (its contrast against every surface is checked by tokens.test.ts), the
 * shared 2px accent focus outline, and a danger line and ring when invalid.
 */
export const SOFT_CONTROL =
  "w-full rounded-lg border-0 border-b border-b-border-strong bg-raised px-3 text-base text-foreground placeholder:text-muted " +
  "transition-shadow duration-(--duration-fast) ease-(--ease-soft) " +
  "read-only:bg-background disabled:cursor-not-allowed disabled:bg-border disabled:text-muted " +
  "aria-[invalid=true]:border-b-danger aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-danger";

export type FieldVariant = "default" | "soft";

function FieldShell({
  id,
  label,
  error,
  hint,
  children,
}: Omit<FieldShellProps, "name"> & { id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={`${id}-error`}
          className="flex items-start gap-1.5 text-sm text-danger"
        >
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

function describedBy(id: string, error?: string, hint?: string) {
  return (
    [error ? `${id}-error` : null, hint ? `${id}-hint` : null]
      .filter(Boolean)
      .join(" ") || undefined
  );
}

export function Field({
  label,
  name,
  error,
  hint,
  className,
  variant = "default",
  ...input
}: FieldShellProps & { variant?: FieldVariant } & Omit<ComponentProps<"input">, "name">) {
  const id = `field-${name}`;
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={cn(variant === "soft" ? SOFT_CONTROL : CONTROL, "h-11", className)}
        {...input}
      />
    </FieldShell>
  );
}

export function TextArea({
  label,
  name,
  error,
  hint,
  className,
  rows = 4,
  variant = "default",
  ...input
}: FieldShellProps & { variant?: FieldVariant } & Omit<ComponentProps<"textarea">, "name">) {
  const id = `field-${name}`;
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <textarea
        id={id}
        name={name}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={cn(variant === "soft" ? SOFT_CONTROL : CONTROL, "min-h-11 py-2.5 leading-normal", className)}
        {...input}
      />
    </FieldShell>
  );
}

/** The native date input. `color-scheme` on the page makes its picker follow the theme. */
export function DateField({
  label,
  name,
  error,
  hint,
  className,
  ...input
}: FieldShellProps & Omit<ComponentProps<"input">, "name" | "type">) {
  const id = `field-${name}`;
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <input
        id={id}
        name={name}
        type="date"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={cn(CONTROL, "h-11 min-w-0", className)}
        {...input}
      />
    </FieldShell>
  );
}
