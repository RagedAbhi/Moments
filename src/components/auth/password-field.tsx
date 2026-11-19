"use client";

import { useState, type ComponentProps } from "react";
import { Field } from "@/components/ui/field";
import { EyeIcon, EyeOffIcon, LockIcon } from "@/components/ui/icons";

/** A password field for the auth screens: a lock on the left and a Show or Hide eye on the right (spec 0018 AC-9). */
export function PasswordField(props: Omit<ComponentProps<typeof Field>, "type" | "icon" | "trailing" | "variant">) {
  const [shown, setShown] = useState(false);
  return (
    <Field
      variant="auth"
      hideLabel
      placeholder={props.label}
      {...props}
      type={shown ? "text" : "password"}
      icon={<LockIcon className="size-5" />}
      trailing={
        <button
          type="button"
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          onClick={() => setShown((value) => !value)}
          className="press inline-flex size-11 items-center justify-center rounded-full text-muted hover:text-foreground"
        >
          {shown ? <EyeOffIcon className="size-5" /> : <EyeIcon className="size-5" />}
        </button>
      }
    />
  );
}
