"use client";

import { useState } from "react";
import { Avatar, type Person } from "@/components/ui/avatar";
import { Dialog } from "@/components/ui/dialog";
import { MESSAGES } from "@/lib/messages";

/** Spec 0010 AC-8: the viewer first when they liked, then the newest likes. */
export function orderLikers(likedBy: Person[], viewerId: string): Person[] {
  const mine = likedBy.filter((p) => p.id === viewerId);
  return [...mine, ...likedBy.filter((p) => p.id !== viewerId)];
}

/**
 * "Liked by You, Ana and 3 others". "3 others" opens a dialog with everyone. With no likes nothing shows.
 */
export function LikedBy({
  likedBy,
  viewerId,
}: {
  likedBy: Person[];
  viewerId: string;
}) {
  const [open, setOpen] = useState(false);
  if (likedBy.length === 0) return null;

  const ordered = orderLikers(likedBy, viewerId);
  const name = (p: Person) => (p.id === viewerId ? "You" : p.displayName);

  if (ordered.length <= 2) {
    return (
      <p className="text-sm">Liked by {ordered.map(name).join(" and ")}</p>
    );
  }

  const shown = ordered.slice(0, 2).map(name).join(", ");
  const rest = ordered.length - 2;
  return (
    <>
      <p className="text-sm">
        Liked by {shown} and{" "}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {rest} {rest === 1 ? "other" : "others"}
        </button>
      </p>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={MESSAGES.likersTitle}
      >
        <ul className="flex flex-col">
          {ordered.map((person) => (
            <li key={person.id} className="flex min-h-11 items-center gap-3">
              <Avatar {...person} size={36} labelled={false} />
              <span>{name(person)}</span>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
