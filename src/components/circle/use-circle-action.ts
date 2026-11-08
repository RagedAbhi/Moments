"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { useToast } from "@/components/ui/toast";
import { initialFormState, type FormState } from "@/lib/form-state";

type CircleAction = (prev: FormState, formData: FormData) => Promise<FormState>;

/**
 * Runs a Circle Server Action from a form and tells the person how it went (spec 0005 AC-11).
 * - A stale page result refreshes the lists.
 * - With `toast` (the default) every message is announced in a toast, which is a live region. Use
 *   `"success"` where the form shows its own errors, or false where it shows every message itself.
 * - `onResult` lets the caller react to the result, for example to update a card.
 */
export function useCircleAction(
  action: CircleAction,
  { toast = true, onResult }: { toast?: boolean | "success"; onResult?: (result: FormState) => void } = {},
) {
  const router = useRouter();
  const { show } = useToast();

  return useActionState<FormState, FormData>(async (prev, formData) => {
    const result = await action(prev, formData);
    if (result.stale) router.refresh();
    if (result.message && (toast === true || result.stale || (toast === "success" && result.ok))) {
      show({ message: result.message, tone: result.stale ? "info" : result.ok ? "success" : "danger" });
    }
    onResult?.(result);
    return result;
  }, initialFormState);
}
