"use client";

import { useState } from "react";
import { cancelRequestAction, lookupPersonAction, respondRequestAction, sendRequestAction } from "@/app/actions/circle";
import { Avatar } from "@/components/ui/avatar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { PersonStatus } from "@/lib/form-state";
import { useCircleAction } from "./use-circle-action";

/** Find one person by their exact username. There is no list of everyone to browse (AC-2, AC-10). */
export function AddFriend() {
  // Each lookup gets a new card, so the card starts from what the server said.
  const [round, setRound] = useState(0);
  const [state, action] = useCircleAction(lookupPersonAction, {
    toast: false,
    onResult: () => setRound((r) => r + 1),
  });

  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-3" noValidate>
        <Field
          label="Their username"
          name="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          defaultValue={state.values?.username}
          hint="Type it exactly. Ask them for it if you do not know it."
          required
        />
        <Banner tone="danger">{state.message}</Banner>
        <SubmitButton variant="quiet" busyLabel="Looking…">
          Find
        </SubmitButton>
      </form>
      {state.person && state.status ? (
        <PersonCard key={round} person={state.person} initial={state.status} />
      ) : null}
    </div>
  );
}

function PersonCard({ person, initial }: { person: { id: string; displayName: string }; initial: PersonStatus }) {
  const [status, setStatus] = useState<PersonStatus>(initial);
  const onResult = (result: { status?: PersonStatus }) => {
    if (result.status) setStatus(result.status);
  };

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-background p-3">
      <Avatar {...person} size={36} labelled={false} />
      <p className="min-w-0 flex-1 truncate font-medium">{person.displayName}</p>
      <PersonAction person={person} status={status} onResult={onResult} />
    </div>
  );
}

function PersonAction({
  person,
  status,
  onResult,
}: {
  person: { id: string; displayName: string };
  status: PersonStatus;
  onResult: (result: { status?: PersonStatus }) => void;
}) {
  const [, send, sending] = useCircleAction(sendRequestAction, { onResult });
  const [, cancel, cancelling] = useCircleAction(cancelRequestAction, { onResult });
  const [, accept, accepting] = useCircleAction(respondRequestAction, { onResult });
  const hidden = <input type="hidden" name="personId" value={person.id} />;

  switch (status) {
    case "self":
      return <p className="text-muted">That is you.</p>;
    case "accepted":
      return <p className="text-muted">Already in your Circle</p>;
    case "sent":
      return (
        <form action={cancel} className="flex items-center gap-3">
          {hidden}
          <span className="text-muted">Request sent</span>
          <Button type="submit" variant="quiet" busy={cancelling}>
            Cancel
          </Button>
        </form>
      );
    case "received":
      return (
        <form action={accept} className="flex items-center gap-3">
          {hidden}
          <input type="hidden" name="accept" value="true" />
          <span className="text-muted">They asked you</span>
          <Button type="submit" busy={accepting}>
            Accept
          </Button>
        </form>
      );
    default:
      return (
        <form action={send}>
          {hidden}
          <Button type="submit" busy={sending}>
            Send request
          </Button>
        </form>
      );
  }
}
