"use client";

import { useEffect, useRef, useState } from "react";
import { cancelRequestAction, respondRequestAction, unfriendAction } from "@/app/actions/circle";
import { HelpThemBackIn } from "@/components/auth/forms";
import { Avatar } from "@/components/ui/avatar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useCircleAction } from "./use-circle-action";

export type Person = { id: string; displayName: string };
export type Friend = Person & { canHelp: boolean };

const ROW = "flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0";

function Name({ person, note }: { person: Person; note?: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <Avatar {...person} size={36} labelled={false} />
      <div className="min-w-0">
        <p className="truncate font-medium">{person.displayName}</p>
        {note ? <p className="text-sm text-muted">{note}</p> : null}
      </div>
    </div>
  );
}

// ---- Friend requests ---------------------------------------------------------------------------

/** Spec 0006 AC-12: only a count, never a title or any content. */
const taggedNote = (count: number) =>
  count <= 0 ? undefined : count === 1 ? "also tagged you in a Moment" : `also tagged you in ${count} Moments`;

/** A request someone sent you: Accept or Decline. Declining tells nobody. */
export function IncomingRequestRow({ person, taggedCount = 0 }: { person: Person; taggedCount?: number }) {
  const [, action, pending] = useCircleAction(respondRequestAction);
  return (
    <li className={ROW}>
      <Name person={person} note={taggedNote(taggedCount)} />
      <form action={action} className="flex gap-2">
        <input type="hidden" name="personId" value={person.id} />
        <Button type="submit" name="accept" value="true" disabled={pending} aria-label={`Accept ${person.displayName}`}>
          Accept
        </Button>
        <Button
          type="submit"
          name="accept"
          value="false"
          variant="quiet"
          disabled={pending}
          aria-label={`Decline ${person.displayName}`}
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
        <Button type="submit" variant="quiet" busy={pending} aria-label={`Cancel request to ${person.displayName}`}>
          Cancel
        </Button>
      </form>
    </li>
  );
}

// ---- Your Circle -------------------------------------------------------------------------------

/**
 * The friend list. When a row goes away after the unfriend dialog, focus moves to the heading so a
 * keyboard or screen reader person is not left on a button that no longer exists (AC-11).
 */
export function FriendList({ friends }: { friends: Friend[] }) {
  const previous = useRef(friends.length);
  useEffect(() => {
    if (friends.length < previous.current) document.getElementById("your-circle-heading")?.focus();
    previous.current = friends.length;
  }, [friends.length]);

  if (friends.length === 0) {
    return (
      <EmptyState title="Your Circle is empty">
        Moments are shared with the people in your Circle. Find someone by{" "}
        <a href="#add-friend" className="font-medium text-accent underline underline-offset-4">
          Add a friend
        </a>
        , or bring in someone new with{" "}
        <a href="#invite" className="font-medium text-accent underline underline-offset-4">
          Invite someone
        </a>
        .
      </EmptyState>
    );
  }
  return (
    <ul className="divide-y divide-border">
      {friends.map((friend) => (
        <FriendRow key={friend.id} friend={friend} />
      ))}
    </ul>
  );
}

function FriendRow({ friend }: { friend: Friend }) {
  const [open, setOpen] = useState(false);
  // "Help them back in" stays out of sight until someone asks for it with More.
  const [more, setMore] = useState(false);
  const [state, action, pending] = useCircleAction(
    async (prev, formData) => {
      const result = await unfriendAction(prev, formData);
      // Closes the dialog on success and when the page was out of date. A failure keeps it open.
      if (result.ok || result.stale) setOpen(false);
      return result;
    },
    { toast: "success" },
  );

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-3">
        <Name person={friend} />
        <Button variant="ghost" onClick={() => setOpen(true)} aria-label={`Remove ${friend.displayName} from your Circle`}>
          Remove
        </Button>
        {friend.canHelp ? (
          <Button
            variant="ghost"
            aria-expanded={more}
            aria-controls={`more-${friend.id}`}
            aria-label={`More options for ${friend.displayName}`}
            onClick={() => setMore((m) => !m)}
          >
            More
          </Button>
        ) : null}
      </div>
      {friend.canHelp && more ? (
        <div id={`more-${friend.id}`} className="mt-2 pl-12">
          <HelpThemBackIn friendId={friend.id} friendName={friend.displayName} />
        </div>
      ) : null}

      <Dialog open={open} onClose={() => setOpen(false)} title={`Remove ${friend.displayName}?`}>
        <p>
          Remove {friend.displayName} from your Circle? Moments you shared stay as they are.
        </p>
        <Banner tone="danger">{state.ok || state.stale ? undefined : state.message}</Banner>
        <form action={action} className="flex flex-wrap justify-end gap-2">
          <input type="hidden" name="personId" value={friend.id} />
          <Button variant="quiet" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" busy={pending}>
            Remove
          </Button>
        </form>
      </Dialog>
    </li>
  );
}
