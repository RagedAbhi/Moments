"use client";

import {
  cancelRequestAction,
  respondRequestAction,
} from "@/app/actions/circle";
import { Avatar } from "@/components/ui/avatar";
import { ROW_NAME, ROW_SUB, SMALL_FILLED, SMALL_TEXT } from "./small-buttons";
import { useCircleAction } from "./use-circle-action";

export type Person = { id: string; displayName: string; username?: string };

// Wraps on a narrow phone so the buttons drop under the name and stay visible, instead of being pushed off the edge.
const ROW = "flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5";

function Name({ person, note }: { person: Person; note?: string }) {
  return (
    <div className="flex min-w-[11rem] flex-1 items-center gap-3">
      <Avatar {...person} size={32} labelled={false} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p className={ROW_NAME}>{person.displayName}</p>
        {person.username ? <p className={ROW_SUB}>@{person.username}</p> : null}
        {note ? <p className="text-xs text-muted">{note}</p> : null}
      </div>
    </div>
  );
}

// ---- Friend requests ---------------------------------------------------------------------------

/** Spec 0006 AC-12: only a count, never a title or any content. */
const taggedNote = (count: number) =>
  count <= 0
    ? undefined
    : count === 1
      ? "also tagged you in a Moment"
      : `also tagged you in ${count} Moments`;

/** A request someone sent you: Accept or Decline. Declining tells nobody. */
export function IncomingRequestRow({
  person,
  taggedCount = 0,
}: {
  person: Person;
  taggedCount?: number;
}) {
  const [, action, pending] = useCircleAction(respondRequestAction);
  return (
    <li className={ROW}>
      <Name person={person} note={taggedNote(taggedCount)} />
      <form action={action} className="ml-auto flex shrink-0 items-center gap-1">
        <input type="hidden" name="personId" value={person.id} />
        <button
          type="submit"
          name="accept"
          value="false"
          disabled={pending}
          aria-label={`Decline ${person.displayName}`}
          className={SMALL_TEXT}
        >
          Decline
        </button>
        <button
          type="submit"
          name="accept"
          value="true"
          disabled={pending}
          aria-label={`Accept ${person.displayName}`}
          className={SMALL_FILLED}
        >
          Accept
        </button>
      </form>
    </li>
  );
}

/** A request you sent: Cancel. */
export function OutgoingRequestRow({ person }: { person: Person }) {
  const [, action, pending] = useCircleAction(cancelRequestAction);
  return (
    <li className={ROW}>
      <Name person={person} />
      <form action={action} className="ml-auto shrink-0">
        <input type="hidden" name="personId" value={person.id} />
        <button
          type="submit"
          disabled={pending}
          aria-busy={pending || undefined}
          aria-label={`Cancel request to ${person.displayName}`}
          className={SMALL_TEXT}
        >
          {pending ? "Cancelling…" : "Cancel"}
        </button>
      </form>
    </li>
  );
}
