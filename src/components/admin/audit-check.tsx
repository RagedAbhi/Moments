"use client";

import { useActionState } from "react";
import { auditCheckAction } from "@/app/actions/admin";
import { Banner } from "@/components/ui/banner";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/form-state";

// Spec 0023 AC-13. The Check button: walks the whole chain and writes an `audit.checked` line with the result.
export function AuditCheck() {
  const [state, action] = useActionState(auditCheckAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-3">
      <SubmitButton busyLabel="Checking…">Check the chain</SubmitButton>
      {state.message ? <Banner tone={state.ok ? "success" : "danger"}>{state.message}</Banner> : null}
    </form>
  );
}
