"use client";

import { useId, useState } from "react";
import { lookupPersonAction, respondRequestAction, sendRequestAction } from "@/app/actions/circle";
import { Avatar, type Person } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { AlertIcon, CloseIcon } from "@/components/ui/icons";
import { LIMITS, isValidUsername, normalizeUsername } from "@/lib/data/rules";
import { initialFormState, type FormState, type PersonStatus } from "@/lib/form-state";
import { MESSAGES } from "@/lib/messages";

// "Who was there" (spec 0006 AC-7 to AC-9). Typing filters the friends held in the page; a full
// username that is not a friend can be looked up exactly. The Circle actions are used as they are,
// so their limits and wording apply. No list of people outside the Circle is ever shown.

export type PickerFriend = Person & { username: string };
/** A person on the Moment. `pending` means a request was sent and they have not accepted yet. */
export type Chosen = Person & { pending: boolean };

const MAX_OTHERS = LIMITS.companionsMax - 1;

type Outcome =
  | { kind: "message"; text: string }
  | { kind: "person"; person: Person; username: string; status: PersonStatus; note?: string };

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

export function PeoplePicker({
  me,
  friends: initialFriends,
  value,
  onChange,
  badIds = [],
}: {
  me: Person;
  friends: PickerFriend[];
  value: Chosen[];
  onChange: (next: Chosen[]) => void;
  /** People the server refused to tag, so their chips can say so. */
  badIds?: string[];
}) {
  const inputId = useId();
  const [friends, setFriends] = useState(initialFriends);
  const [query, setQuery] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);

  const q = normalizeUsername(query.replace(/^@/, "").trim());
  const chosenIds = new Set(value.map((p) => p.id));
  const full = value.length >= MAX_OTHERS;
  const matches = q === "" ? [] : friends.filter((f) => f.displayName.toLowerCase().includes(q) || f.username.toLowerCase().includes(q));
  // A full username that no friend has exactly: offer an exact lookup.
  const canFind = isValidUsername(q) && !friends.some((f) => f.username.toLowerCase() === q);

  const add = (person: Chosen) => {
    if (chosenIds.has(person.id) || person.id === me.id) return;
    if (value.length >= MAX_OTHERS) return;
    onChange([...value, person]);
    setQuery("");
    setOutcome(null);
  };
  const rememberFriend = (person: Person, username: string) =>
    setFriends((list) => (list.some((f) => f.id === person.id) ? list : [...list, { ...person, username }]));

  async function find() {
    if (busy) return;
    setBusy(true);
    setOutcome(null);
    try {
      const result: FormState = await lookupPersonAction(initialFormState, form({ username: q }));
      if (result.person && result.status) {
        setOutcome({ kind: "person", person: result.person, username: q, status: result.status });
      } else {
        setOutcome({ kind: "message", text: result.message ?? MESSAGES.lookupNotFound });
      }
    } catch {
      setOutcome({ kind: "message", text: MESSAGES.generic });
    } finally {
      setBusy(false);
    }
  }

  async function act(o: Extract<Outcome, { kind: "person" }>) {
    if (busy) return;
    const { person, username, status } = o;
    if (status === "accepted") {
      rememberFriend(person, username);
      add({ ...person, pending: false });
      return;
    }
    if (status === "sent") {
      add({ ...person, pending: true });
      return;
    }
    setBusy(true);
    try {
      const result =
        status === "received"
          ? await respondRequestAction(initialFormState, form({ personId: person.id, accept: "true" }))
          : await sendRequestAction(initialFormState, form({ personId: person.id }));
      if (!result.ok) {
        // The Circle message stands, and no chip is added.
        setOutcome({ kind: "message", text: result.message ?? MESSAGES.generic });
      } else if (result.status === "accepted") {
        // Accepted at once (they had asked you, or you were already friends): a normal friend chip.
        rememberFriend(person, username);
        add({ ...person, pending: false });
      } else {
        add({ ...person, pending: true });
      }
    } catch {
      setOutcome({ kind: "message", text: MESSAGES.generic });
    } finally {
      setBusy(false);
    }
  }

  const hasPending = value.some((p) => p.pending);
  const bad = new Set(badIds);

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-2" aria-label="People on this Moment">
        <li className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-background py-1 pl-1.5 pr-3">
          <Avatar {...me} size={28} labelled={false} />
          <span>You</span>
        </li>
        {value.map((person) => (
          <li
            key={person.id}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong bg-card py-1 pl-1.5 pr-1"
          >
            <Avatar {...person} size={28} labelled={false} />
            <span className="min-w-0 max-w-40 truncate">{person.displayName}</span>
            {person.pending ? <span className="text-sm text-muted">Pending</span> : null}
            {bad.has(person.id) ? (
              <span className="flex items-center gap-1 text-sm text-danger">
                <AlertIcon className="size-4" />
                Can&apos;t be added any more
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

      <label htmlFor={inputId} className="sr-only">
        Search your friends by name or username
      </label>
      <input
        id={inputId}
        type="search"
        value={query}
        placeholder="Search friends by name or username"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        disabled={full}
        onChange={(event) => {
          setQuery(event.target.value);
          setOutcome(null);
        }}
        className="h-11 w-full rounded-md border border-border-strong bg-card px-3 text-base text-foreground placeholder:text-muted focus-visible:shadow-glow disabled:cursor-not-allowed disabled:border-border disabled:bg-border disabled:text-muted"
      />
      {full ? <p className="text-sm text-muted">{MESSAGES.pickerFull}</p> : null}
      <p role="status" className="sr-only">
        {q === "" ? "" : `${matches.length} ${matches.length === 1 ? "friend matches" : "friends match"}`}
      </p>

      {!full && q !== "" ? (
        <ul className="flex flex-col overflow-hidden rounded-md border border-border-strong bg-card">
          {matches.map((friend) => {
            const chosen = chosenIds.has(friend.id);
            return (
              <li key={friend.id} className="border-b border-border last:border-b-0">
                <button
                  type="button"
                  disabled={chosen}
                  onClick={() => add({ id: friend.id, displayName: friend.displayName, pending: false })}
                  className="flex min-h-11 w-full items-center gap-3 px-3 py-1.5 text-left hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent disabled:cursor-default disabled:text-muted disabled:hover:bg-transparent"
                >
                  <Avatar {...friend} size={28} labelled={false} />
                  <span className="min-w-0 flex-1 truncate">
                    {friend.displayName} <span className="text-sm text-muted">@{friend.username}</span>
                  </span>
                  {chosen ? <span className="text-sm">Added</span> : null}
                </button>
              </li>
            );
          })}
          {canFind ? (
            <li className="border-b border-border last:border-b-0">
              <button
                type="button"
                disabled={busy}
                onClick={find}
                className="flex min-h-11 w-full items-center gap-3 px-3 py-1.5 text-left hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent disabled:cursor-wait"
              >
                Find @{q}
              </button>
            </li>
          ) : null}
          {matches.length === 0 && !canFind ? <li className="px-3 py-2 text-muted">No friends match. Type a full username to find someone.</li> : null}
        </ul>
      ) : null}

      {outcome ? <OutcomeRow outcome={outcome} chosen={chosenIds} busy={busy} onAct={act} /> : null}

      {hasPending ? <p className="text-sm text-muted">{MESSAGES.pendingNote}</p> : null}
    </div>
  );
}

function OutcomeRow({
  outcome,
  chosen,
  busy,
  onAct,
}: {
  outcome: Outcome;
  chosen: Set<string>;
  busy: boolean;
  onAct: (outcome: Extract<Outcome, { kind: "person" }>) => void;
}) {
  if (outcome.kind === "message") {
    return (
      <p role="alert" className="flex items-start gap-1.5 text-sm text-danger">
        <AlertIcon className="mt-0.5 size-4 shrink-0" />
        <span>{outcome.text}</span>
      </p>
    );
  }
  const { person, status } = outcome;
  const label: Record<Exclude<PersonStatus, "self">, string> = {
    none: "Send request and tag",
    sent: "Request sent, tag until they accept",
    received: "Accept and tag",
    accepted: "Add",
  };
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-background p-3">
      <Avatar {...person} size={28} labelled={false} />
      <p className="min-w-0 flex-1 truncate font-medium">{person.displayName}</p>
      {status === "self" ? (
        <p className="text-muted">That is you.</p>
      ) : chosen.has(person.id) ? (
        <p className="text-muted">Added</p>
      ) : (
        <Button variant="quiet" busy={busy} onClick={() => onAct(outcome)}>
          {label[status]}
        </Button>
      )}
    </div>
  );
}
