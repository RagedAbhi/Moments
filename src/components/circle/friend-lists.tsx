"use client";

import {
  cancelRequestAction,
  respondRequestAction,
} from "@/app/actions/circle";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useCircleAction } from "./use-circle-action";

export type Person = { id: string; displayName: string; username?: string };

const ROW = "flex items-center gap-3 py-3";

function Name({ person, note }: { person: Person; note?: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <Avatar {...person} size={48} labelled={false} />
      <div className="min-w-0">
        <p className="truncate font-semibold">{person.displayName}</p>
        {person.username ? <p className="truncate text-sm text-muted">@{person.username}</p> : null}
        {note ? <p className="text-sm text-muted">{note}</p> : null}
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
      <form action={action} className="flex gap-2">
        <input type="hidden" name="personId" value={person.id} />
        <Button
          type="submit"
          name="accept"
          value="true"
          disabled={pending}
          aria-label={`Accept ${person.displayName}`}
          className="min-h-9 rounded-full px-4 text-sm"
        >
          Accept
        </Button>
        <Button
          type="submit"
          name="accept"
          value="false"
          variant="ghost"
          disabled={pending}
          aria-label={`Decline ${person.displayName}`}
          className="min-h-9 rounded-full bg-raised px-3 text-sm text-muted"
        >
          Decline
        </Button>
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
      <form action={action}>
        <input type="hidden" name="personId" value={person.id} />
        <Button
          type="submit"
          variant="secondary"
          busy={pending}
          aria-label={`Cancel request to ${person.displayName}`}
        >
          Cancel
        </Button>
      </form>
    </li>
  );
}
