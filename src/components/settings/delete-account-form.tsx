"use client";

import { useActionState } from "react";
import { deleteAccountAction } from "@/app/actions/account";
import { Banner } from "@/components/ui/banner";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/form-state";

/** Spec 0021 AC-6. The password is the confirmation. The words say plainly what is kept, and for how long. */
export function DeleteAccountForm({ keepDays, undoDays }: { keepDays: number; undoDays: number }) {
  const [state, action] = useActionState(deleteAccountAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-2 text-sm text-muted">
        <p>
          Deleting your account hides you and everything you shared from everyone straight away, and signs you out on every device.
        </p>
        <p>
          You can change your mind for {undoDays} days: sign in with your username and password and press Restore my account.
        </p>
        <p>
          Some data is kept for {keepDays} days, because the law asks us to keep removed content and account details for a legal
          period. Your photos stay in private storage until then and nobody can see them.
        </p>
        <p>Echoes you wrote on other people&rsquo;s Moments stay, shown as Former member.</p>
      </div>
      <Field
        label="Your password"
        name="password"
        type="password"
        autoComplete="current-password"
        error={state.errors?.password}
        required
      />
      <Banner tone="danger">{state.message}</Banner>
      <SubmitButton variant="danger" busyLabel="Deleting…">
        Delete my account
      </SubmitButton>
    </form>
  );
}
