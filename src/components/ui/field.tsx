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
  /** Keeps the label for screen readers and hides it from sight (the auth screens use the placeholder). */
  hideLabel?: boolean;
  /** Sets the hint small and flush right, under the field. */
  hintEnd?: boolean;
};

const CONTROL =
  "w-full rounded-control border border-border-strong bg-card px-3 text-base text-foreground placeholder:text-muted " +
  "transition-shadow duration-(--duration-fast) ease-(--ease-soft) focus-visible:border-accent " +
  "read-only:bg-background disabled:cursor-not-allowed disabled:border-border disabled:bg-border disabled:text-muted " +
  "aria-[invalid=true]:border-danger";

/**
 * Spec 0014 AC-13: the lighter look the composer uses. A filled surface, no outer border, one line at the
 * bottom in the strong border token (its contrast against every surface is checked by tokens.test.ts), the
 * shared 2px accent focus outline, and a danger line and ring when invalid.
 */
export const SOFT_CONTROL =
  "w-full rounded-control border-0 border-b border-b-border-strong bg-raised px-3 text-base text-foreground placeholder:text-muted " +
  "transition-shadow duration-(--duration-fast) ease-(--ease-soft) " +
  "read-only:bg-background disabled:cursor-not-allowed disabled:bg-border disabled:text-muted " +
  "aria-[invalid=true]:border-b-danger aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-danger";

/** The auth screens' field: a 52px filled surface with a 1px border and a 12px radius (spec 0018 AC-9). */
const AUTH_CONTROL =
  "h-[52px] w-full rounded-2xl border border-border bg-card px-4 text-base text-foreground placeholder:text-muted " +
  "transition-shadow duration-(--duration-fast) ease-(--ease-soft) focus-visible:border-accent " +
  "disabled:cursor-not-allowed disabled:bg-border disabled:text-muted aria-[invalid=true]:border-danger";

export type FieldVariant = "default" | "soft" | "auth";

function FieldShell({
  id,
  label,
  error,
  hint,
  children,
  hideLabel,
  hintEnd,
}: Omit<FieldShellProps, "name"> & { id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className={hideLabel ? "sr-only" : "text-sm font-medium"}
      >
        {label}
      </label>
      {children}
      {hint ? (
        <p
          id={`${id}-hint`}
          className={
            hintEnd ? "text-right text-xs text-muted" : "text-sm text-muted"
          }
        >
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
  hideLabel,
  hintEnd,
  icon,
  trailing,
  ...input
}: FieldShellProps & {
  variant?: FieldVariant;
  /** An icon inside the field, on the left. */
  icon?: ReactNode;
  /** A control inside the field, on the right (the password eye). */
  trailing?: ReactNode;
} & Omit<ComponentProps<"input">, "name">) {
  const id = `field-${name}`;
  const control = (
    <input
      id={id}
      name={name}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, error, hint)}
      className={cn(
        variant === "soft"
          ? SOFT_CONTROL
          : variant === "auth"
            ? AUTH_CONTROL
            : CONTROL,
        variant === "auth" ? false : "h-11",
        icon ? "pl-12" : false,
        trailing ? "pr-14" : false,
        className,
      )}
      {...input}
    />
  );
  return (
    <FieldShell
      id={id}
      label={label}
      error={error}
      hint={hint}
      hideLabel={hideLabel}
      hintEnd={hintEnd}
    >
      {icon || trailing ? (
        <div className="relative">
          {icon ? (
            <span
              aria-hidden
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
            >
              {icon}
            </span>
          ) : null}
          {control}
          {trailing ? (
            <span className="absolute right-1 top-1/2 -translate-y-1/2">
              {trailing}
            </span>
          ) : null}
        </div>
      ) : (
        control
      )}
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
}: FieldShellProps & { variant?: FieldVariant } & Omit<
    ComponentProps<"textarea">,
    "name"
  >) {
  const id = `field-${name}`;
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <textarea
        id={id}
        name={name}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={cn(
          variant === "soft" ? SOFT_CONTROL : CONTROL,
          "min-h-11 py-2.5 leading-normal",
          className,
        )}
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
