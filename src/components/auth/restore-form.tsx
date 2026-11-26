"use client";

import { useActionState } from "react";
import { restoreAccountAction } from "@/app/actions/account";
import { Banner } from "@/components/ui/banner";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/form-state";

/** Spec 0021 AC-7. One button. The short restore cookie (set by the right password) says which account. */
export function RestoreForm() {
  const [state, action] = useActionState(restoreAccountAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Banner tone="danger">{state.message}</Banner>
      <SubmitButton busyLabel="Restoring…" className="w-full min-h-[52px] rounded-full text-base font-semibold">
        Restore my account
      </SubmitButton>
    </form>
  );
}
