"use client";

import { Avatar, type Person } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { AlertIcon, CloseIcon } from "@/components/ui/icons";
import { normalizeUsername } from "@/lib/data/rules";
import { cannotMention } from "@/lib/messages";

// Shared by the Echo field (spec 0009 AC-5, AC-6 and spec 0010 AC-14): filtering the friends held in the page
// and the removable chips of the people chosen.

export type MentionFriend = Person & { username: string };

/** Case insensitive match on name or username, never a person already chosen. */
export function filterMentionable(
  friends: MentionFriend[],
  query: string,
  chosen: Person[],
): MentionFriend[] {
  const q = normalizeUsername(query.replace(/^@/, "").trim());
  const taken = new Set(chosen.map((p) => p.id));
  return friends.filter(
    (f) =>
      !taken.has(f.id) &&
      (q === "" ||
        f.displayName.toLowerCase().includes(q) ||
        f.username.toLowerCase().includes(q)),
  );
}

export function MentionChips({
  value,
  onChange,
  badIds = [],
}: {
  value: Person[];
  onChange: (next: Person[]) => void;
  /** People the server refused, so their chips can say so. */
  badIds?: string[];
}) {
  if (value.length === 0) return null;
  const bad = new Set(badIds);
  return (
    <ul className="flex flex-wrap gap-2" aria-label="People you mention">
      {value.map((person) => (
        <li
          key={person.id}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong bg-card py-1 pl-1.5 pr-1"
        >
          <Avatar {...person} size={28} labelled={false} />
          <span className="min-w-0 max-w-40 truncate">{person.displayName}</span>
          {bad.has(person.id) ? (
            <span className="flex items-center gap-1 text-sm text-danger">
              <AlertIcon className="size-4" />
              {cannotMention(person.displayName)}
            </span>
          ) : null}
          <Button
            variant="ghost"
            iconOnly
            aria-label={`Remove ${person.displayName}`}
            onClick={() => onChange(value.filter((p) => p.id !== person.id))}
          >
            <CloseIcon className="size-4" />
          </Button>
        </li>
      ))}
    </ul>
  );
}
