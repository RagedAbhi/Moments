"use client";

import { useActionState } from "react";
import {
  adminCodeAction,
  adminPasswordAction,
  adminRestartAction,
} from "@/app/actions/admin";
import { PasswordField } from "@/components/auth/password-field";
import { Banner } from "@/components/ui/banner";
import { Field } from "@/components/ui/field";
import { UserIcon } from "@/components/ui/icons";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/form-state";

// Spec 0022. The two admin sign in forms, in the look of the normal sign in screens.
const AUTH = { variant: "auth", hideLabel: true } as const;
const PILL = "w-full min-h-[52px] rounded-full text-base font-semibold";

export function AdminPasswordForm() {
  const [state, action] = useActionState(adminPasswordAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field
        {...AUTH}
        label="Username"
        name="username"
        placeholder="Username"
        icon={<UserIcon className="size-5" />}
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        defaultValue={state.values?.username}
        required
      />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        required
      />
      <Banner tone="danger">{state.message}</Banner>
      <SubmitButton className={PILL} busyLabel="Checking…">
        Continue
      </SubmitButton>
    </form>
  );
}

export function AdminCodeForm({ maskedEmail }: { maskedEmail: string }) {
  const [state, action] = useActionState(adminCodeAction, initialFormState);
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-4" noValidate>
        <p className="text-center text-muted">
          We sent a 6 digit code to {maskedEmail}. It works for 10 minutes.
        </p>
        <Field
          {...AUTH}
          label="Code"
          name="code"
          placeholder="6 digit code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
        />
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" name="remember" className="size-5" />
          Remember this device for 30 days
        </label>
        <Banner tone="danger">{state.message}</Banner>
        <SubmitButton className={PILL} busyLabel="Checking…">
          Sign in
        </SubmitButton>
      </form>
      <form action={adminRestartAction} className="text-center">
        <button
          type="submit"
          className="press min-h-11 text-sm text-muted underline"
        >
          Start again
        </button>
      </form>
    </div>
  );
}
