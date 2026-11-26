"use client";

import { useActionState, useState, useTransition, type ReactNode } from "react";
import {
  addRequestNoteAction,
  closeRequestAction,
  exportItemAction,
  exportRequestAction,
  extendPurgeAction,
  placeHoldAction,
  recordRequestAction,
  releaseHoldAction,
} from "@/app/actions/legal-holds";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, TextArea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { REQUEST_LIMITS } from "@/lib/data/hold-rules";
import { initialFormState, type FormState } from "@/lib/form-state";

// Spec 0025 AC-15, AC-17. The forms of the requests screens and the Legal hold block. Each is one labelled form that
// stacks on a phone; the notice sits under the fields. The admin is read from the session on the server, never from here.

const CARD = "flex flex-col gap-3 rounded-control border border-border bg-card p-4";
const SELECT = "min-h-11 rounded-control border border-border-strong bg-card px-3 text-base";

function Shell({
  title,
  intro,
  state,
  action,
  children,
  button,
  busy,
  variant,
}: {
  title?: string;
  intro?: string;
  state: FormState;
  action: (payload: FormData) => void;
  children: ReactNode;
  button: string;
  busy: string;
  variant?: "danger";
}) {
  return (
    <form action={action} className={CARD}>
      {title ? <h3 className="text-base font-semibold">{title}</h3> : null}
      {intro ? <p className="text-sm text-muted">{intro}</p> : null}
      {children}
      {state.message ? <Banner tone={state.ok ? "success" : "danger"}>{state.message}</Banner> : null}
      <div>
        <SubmitButton variant={variant} busyLabel={busy}>
          {button}
        </SubmitButton>
      </div>
    </form>
  );
}

export function RecordRequestForm() {
  const [state, action] = useActionState(recordRequestAction, initialFormState);
  const v = state.values ?? {};
  return (
    <Shell state={state} action={action} button="Record request" busy="Saving…">
      <Field label="Reference (1 to 80 characters)" name="reference" required maxLength={REQUEST_LIMITS.referenceMax} defaultValue={v.reference} />
      <Field label="Authority and contact (1 to 200 characters)" name="authority" required maxLength={REQUEST_LIMITS.authorityMax} defaultValue={v.authority} />
      <Field label="Date received" name="receivedOn" type="date" required defaultValue={v.receivedOn} hint="A day, not in the future." />
      <TextArea label="What was asked (1 to 1000 characters)" name="summary" required maxLength={REQUEST_LIMITS.summaryMax} rows={5} defaultValue={v.summary} />
    </Shell>
  );
}

export function AddNoteForm({ requestId }: { requestId: string }) {
  const [state, action] = useActionState(addRequestNoteAction, initialFormState);
  return (
    <Shell title="Add a note" state={state} action={action} button="Add note" busy="Adding…">
      <input type="hidden" name="requestId" value={requestId} />
      <TextArea label="Note (1 to 1000 characters)" name="text" required maxLength={REQUEST_LIMITS.noteMax} rows={3} defaultValue={state.ok ? "" : state.values?.text} />
    </Shell>
  );
}

export function CloseRequestForm({ requestId }: { requestId: string }) {
  const [state, action] = useActionState(closeRequestAction, initialFormState);
  return (
    <Shell
      title="Close this request"
      intro="Every hold must be released first. A closed request cannot be reopened and takes notes only."
      state={state}
      action={action}
      button="Close request"
      busy="Closing…"
    >
      <input type="hidden" name="requestId" value={requestId} />
      <TextArea label="Closing note (1 to 1000 characters)" name="note" required maxLength={REQUEST_LIMITS.noteMax} rows={3} defaultValue={state.values?.note} />
    </Shell>
  );
}

/** On a request page: any kind, the item's own id (or the username for an account). */
export function PlaceHoldOnRequestForm({ requestId }: { requestId: string }) {
  const [state, action] = useActionState(placeHoldAction, initialFormState);
  const v = state.values ?? {};
  return (
    <Shell
      title="Hold a deleted item"
      intro="Use the item's own id (the Moment or Echo id, not the archive id), or the username of a deleted account."
      state={state}
      action={action}
      button="Place hold"
      busy="Placing…"
    >
      <input type="hidden" name="requestId" value={requestId} />
      <label className="flex flex-col gap-1 text-sm">
        Kind
        <select name="targetKind" defaultValue="moment" className={SELECT}>
          <option value="moment">Moment</option>
          <option value="echo">Echo</option>
          <option value="account">Account</option>
        </select>
      </label>
      <Field label="Item id or username" name="target" required spellCheck={false} autoCapitalize="none" maxLength={64} defaultValue={state.ok ? "" : v.target} />
      <TextArea label="Reason (1 to 500 characters)" name="reason" required maxLength={REQUEST_LIMITS.reasonMax} rows={3} defaultValue={state.ok ? "" : v.reason} />
    </Shell>
  );
}

/** On an item page: the target is fixed, the admin picks one of the open requests. */
export function PlaceHoldOnItemForm({
  kind,
  target,
  pageId,
  requests,
}: {
  kind: "moment" | "echo" | "account";
  /** The item id, or the username for an account. */
  target: string;
  /** The id of the page, for refreshing it. */
  pageId: string;
  requests: { id: string; label: string }[];
}) {
  const [state, action] = useActionState(placeHoldAction, initialFormState);
  return (
    <Shell title="Place a hold" state={state} action={action} button="Place hold" busy="Placing…">
      <input type="hidden" name="targetKind" value={kind} />
      <input type="hidden" name="target" value={target} />
      <input type="hidden" name="pageId" value={pageId} />
      {requests.length === 0 ? (
        <p className="text-sm text-muted">No open request. Record one first under Requests.</p>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-sm">
            Under request
            <select name="requestId" required defaultValue="" className={SELECT}>
              <option value="" disabled>
                Choose a request
              </option>
              {requests.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <TextArea label="Reason (1 to 500 characters)" name="reason" required maxLength={REQUEST_LIMITS.reasonMax} rows={3} defaultValue={state.ok ? "" : state.values?.reason} />
        </>
      )}
    </Shell>
  );
}

export function ReleaseHoldForm({ holdId, requestId, kind, pageId }: { holdId: string; requestId: string; kind: string; pageId: string }) {
  const [state, action] = useActionState(releaseHoldAction, initialFormState);
  return (
    <Shell state={state} action={action} button="Release hold" busy="Releasing…">
      <input type="hidden" name="holdId" value={holdId} />
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="targetKind" value={kind} />
      <input type="hidden" name="pageId" value={pageId} />
      <TextArea label="Reason for releasing (1 to 500 characters)" name="reason" required maxLength={REQUEST_LIMITS.reasonMax} rows={2} defaultValue={state.values?.reason} />
    </Shell>
  );
}

export function ExtendForm({ kind, targetId }: { kind: "moment" | "echo" | "account"; targetId: string }) {
  const [state, action] = useActionState(extendPurgeAction, initialFormState);
  const v = state.values ?? {};
  return (
    <Shell
      title="Extend the purge date"
      intro="Pick a later day, up to 5 years from today. The date never moves earlier."
      state={state}
      action={action}
      button="Extend"
      busy="Extending…"
    >
      <input type="hidden" name="targetKind" value={kind} />
      <input type="hidden" name="targetId" value={targetId} />
      <Field label="New day" name="day" type="date" required defaultValue={state.ok ? "" : v.day} />
      <TextArea label="Note (1 to 500 characters)" name="note" required maxLength={REQUEST_LIMITS.reasonMax} rows={2} defaultValue={state.ok ? "" : v.note} />
    </Shell>
  );
}

/** AC-12. Makes the file on the server, saves it from the page, and shows its fingerprint. Nothing is stored. */
export function ExportButton({ request, kind, targetId }: { request?: boolean; kind?: string; targetId: string }) {
  const [state, setState] = useState<{ message?: string; ok?: boolean; sha256?: string; bytes?: number; filename?: string }>({});
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const result = request ? await exportRequestAction(targetId) : await exportItemAction(kind ?? "", targetId);
      if (!result.ok) {
        setState({ message: result.message });
        return;
      }
      const url = URL.createObjectURL(new Blob([result.json], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = result.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setState({ ok: true, sha256: result.sha256, bytes: result.bytes, filename: result.filename });
    });
  }

  return (
    <div className={CARD}>
      <h3 className="text-base font-semibold">Export</h3>
      <p className="text-sm text-muted">
        One JSON file with a fingerprint you can use to show it was not changed. It has no photo files. {request ? "Request notes are left out." : ""}
      </p>
      <div>
        <Button type="button" onClick={run} busy={pending}>
          {pending ? "Making the file…" : "Export"}
        </Button>
      </div>
      {state.message ? <Banner tone="danger">{state.message}</Banner> : null}
      {state.ok ? (
        <Banner tone="success">
          Saved {state.filename} ({state.bytes} bytes). SHA 256: <code className="break-all">{state.sha256}</code>
        </Banner>
      ) : null}
    </div>
  );
}
