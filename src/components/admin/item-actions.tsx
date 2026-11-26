"use client";

import { useActionState } from "react";
import {
  adminDeleteItemAction,
  adminRestoreItemAction,
} from "@/app/actions/admin-console";
import { Banner } from "@/components/ui/banner";
import { TextArea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  ADMIN_REASON_TYPES,
  ADMIN_REASON_TYPE_WORDS,
} from "@/lib/data/admin-rules";
import { initialFormState } from "@/lib/form-state";

// Spec 0024 AC-10, AC-11. The two changes the console can make. Both need a written note; Delete also needs a type.

export function DeleteItemForm({
  kind,
  id,
}: {
  kind: "moment" | "echo";
  id: string;
}) {
  const [state, action] = useActionState(
    adminDeleteItemAction,
    initialFormState,
  );
  return (
    <form
      action={action}
      className="flex flex-col gap-3 rounded-control border border-border bg-card p-4"
    >
      <h2 className="text-lg font-semibold">Delete this {kind}</h2>
      <p className="text-sm text-muted">
        It disappears from every person at once and is kept for the retention
        period. You can restore it. The author is not told.
      </p>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <label className="flex flex-col gap-1 text-sm">
        Why
        <select
          name="reasonType"
          required
          defaultValue={state.values?.reasonType ?? ""}
          className="min-h-11 rounded-control border border-border-strong bg-card px-3 text-base"
        >
          <option value="" disabled>
            Choose a reason
          </option>
          {ADMIN_REASON_TYPES.map((type) => (
            <option key={type} value={type}>
              {ADMIN_REASON_TYPE_WORDS[type]}
            </option>
          ))}
        </select>
      </label>
      <TextArea
        label="Note (1 to 500 characters)"
        name="note"
        required
        maxLength={500}
        rows={3}
        defaultValue={state.values?.note ?? ""}
      />
      {state.message ? (
        <Banner tone={state.ok ? "success" : "danger"}>{state.message}</Banner>
      ) : null}
      <div>
        <SubmitButton variant="danger" busyLabel="Deleting…">
          Delete
        </SubmitButton>
      </div>
    </form>
  );
}

export function RestoreItemForm({
  kind,
  id,
  archiveId,
}: {
  kind: "moment" | "echo";
  id: string;
  archiveId: string;
}) {
  const [state, action] = useActionState(
    adminRestoreItemAction,
    initialFormState,
  );
  return (
    <form
      action={action}
      className="flex flex-col gap-3 rounded-control border border-border bg-card p-4"
    >
      <h2 className="text-lg font-semibold">Restore this {kind}</h2>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="archiveId" value={archiveId} />
      <TextArea
        label="Note (1 to 500 characters)"
        name="note"
        required
        maxLength={500}
        rows={3}
        defaultValue={state.values?.note ?? ""}
      />
      {state.message ? (
        <Banner tone={state.ok ? "success" : "danger"}>{state.message}</Banner>
      ) : null}
      <div>
        <SubmitButton busyLabel="Restoring…">Restore</SubmitButton>
      </div>
    </form>
  );
}
