"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  addFriendByEmailAction,
  checkInviteEmailAction,
  lookupPersonAction,
  respondRequestAction,
  sendRequestAction,
} from "@/app/actions/circle";
import { Avatar, type Person } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SOFT_CONTROL } from "@/components/ui/field";
import { AlertIcon, CloseIcon, MailIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { LIMITS, isValidUsername, normalizeUsername } from "@/lib/data/rules";
import {
  initialFormState,
  type FormState,
  type PersonStatus,
} from "@/lib/form-state";
import { MESSAGES } from "@/lib/messages";

// "Who was there" (spec 0006 AC-7 to AC-9). Typing filters the friends held in the page; a full
// username that is not a friend can be looked up exactly. The Circle actions are used as they are,
// so their limits and wording apply. No list of people outside the Circle is ever shown.
// Spec 0020 AC-4: when no one is found, an email address can be added as an invitee. The address is only held
// here until Share; the invite email is sent when the Moment is saved.

export type PickerFriend = Person & { username: string };
/** A person on the Moment. `pending` means a request was sent and they have not accepted yet. */
export type Chosen = Person & { pending: boolean };

const MAX_OTHERS = LIMITS.companionsMax - 1;

type Outcome =
  | { kind: "message"; text: string }
  | {
      kind: "person";
      person: Person;
      username: string;
      status: PersonStatus;
      note?: string;
    };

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
  invitees = [],
  onInviteesChange,
  reservedSlots = 0,
}: {
  me: Person;
  friends: PickerFriend[];
  value: Chosen[];
  onChange: (next: Chosen[]) => void;
  /** People the server refused to tag, so their chips can say so. */
  badIds?: string[];
  /** Addresses of people with no account who will be invited when the Moment is shared (spec 0020). */
  invitees?: string[];
  onInviteesChange?: (next: string[]) => void;
  /** Existing pending email invites already saved on this Moment (edit mode). */
  reservedSlots?: number;
}) {
  const inputId = useId();
  const [friends, setFriends] = useState(initialFriends);
  const [query, setQuery] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [activeAt, setActiveAt] = useState(0);
  // Spec 0020: the "invite by email" box under a search that found no one.
  const [mailing, setMailing] = useState(false);
  const [emailText, setEmailText] = useState("");
  const [mailNote, setMailNote] = useState<string | null>(null);
  const [friendEmail, setFriendEmail] = useState<string | null>(null);
  const [mailBusy, setMailBusy] = useState(false);
  const listId = `${inputId}-list`;
  const input = useRef<HTMLInputElement>(null);
  // Exact lookups already made this visit, so typing the same name again costs no request.
  const looked = useRef(new Map<string, Outcome>());

  const q = normalizeUsername(query.replace(/^@/, "").trim());
  const chosenIds = new Set(value.map((p) => p.id));
  const full = value.length + invitees.length + reservedSlots >= MAX_OTHERS;
  const matches =
    q === ""
      ? []
      : friends.filter(
          (f) =>
            f.displayName.toLowerCase().includes(q) ||
            f.username.toLowerCase().includes(q),
        );
  // A full username that matches none of your friends is looked up exactly, by itself (no Find button).
  // Partial names never search people outside your Circle (spec 0005).
  const autoLookup = !full && isValidUsername(q) && matches.length === 0;

  const add = (person: Chosen) => {
    if (chosenIds.has(person.id) || person.id === me.id) return;
    if (value.length + invitees.length + reservedSlots >= MAX_OTHERS) return;
    onChange([...value, person]);
    setQuery("");
    setOutcome(null);
    input.current?.focus();
  };
  const rememberFriend = (person: Person, username: string) =>
    setFriends((list) =>
      list.some((f) => f.id === person.id)
        ? list
        : [...list, { ...person, username }],
    );

  async function find(name: string) {
    setBusy(true);
    try {
      const result: FormState = await lookupPersonAction(
        initialFormState,
        form({ username: name }),
      );
      if (result.person && result.status === "accepted") {
        // Already a friend (for example accepted after this page loaded): no extra step.
        rememberFriend(result.person, name);
        add({ ...result.person, pending: false });
        return;
      }
      const next: Outcome =
        result.person && result.status
          ? {
              kind: "person",
              person: result.person,
              username: name,
              status: result.status,
            }
          : {
              kind: "message",
              text: result.message ?? MESSAGES.lookupNotFound,
            };
      looked.current.set(name, next);
      setOutcome(next);
    } catch {
      setOutcome({ kind: "message", text: MESSAGES.generic });
    } finally {
      setBusy(false);
    }
  }

  // Wait for a short pause in typing, then look the name up once.
  useEffect(() => {
    if (!autoLookup) return;
    const cached = looked.current.get(q);
    if (cached) {
      setOutcome(cached);
      return;
    }
    const timer = setTimeout(() => void find(q), 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `find` only uses its argument and stable setters
  }, [q, autoLookup]);

  function resetMail() {
    setMailing(false);
    setEmailText("");
    setMailNote(null);
    setFriendEmail(null);
  }

  /** AC-4, AC-10, AC-11. Asks the server before adding the chip: a bad address, an existing account or a repeat is refused here. */
  async function addInvitee() {
    const typed = emailText.trim().toLowerCase();
    if (typed === "" || mailBusy || !onInviteesChange) return;
    if (invitees.includes(typed)) {
      setMailNote("That address is already added.");
      return;
    }
    setMailBusy(true);
    setFriendEmail(null);
    try {
      const result = await checkInviteEmailAction(typed);
      if (result.state === "ok") {
        onInviteesChange([...invitees, result.email]);
        resetMail();
        setQuery("");
        setOutcome(null);
        input.current?.focus();
      } else if (result.state === "exists") {
        setMailNote(MESSAGES.inviteEmailExists);
        setFriendEmail(result.email);
      } else if (result.state === "sent_today")
        setMailNote(MESSAGES.inviteEmailAlreadySent);
      else if (result.state === "throttled")
        setMailNote(MESSAGES.inviteEmailThrottled);
      else setMailNote(MESSAGES.inviteEmailInvalid);
    } catch {
      setMailNote(MESSAGES.generic);
    } finally {
      setMailBusy(false);
    }
  }

  async function addFriendByMail() {
    if (!friendEmail || mailBusy) return;
    setMailBusy(true);
    try {
      const result = await addFriendByEmailAction(
        initialFormState,
        form({ email: friendEmail }),
      );
      setMailNote(result.message ?? MESSAGES.generic);
      setFriendEmail(null);
    } catch {
      setMailNote(MESSAGES.generic);
    } finally {
      setMailBusy(false);
    }
  }

  async function act(o: Extract<Outcome, { kind: "person" }>) {
    if (busy) return;
    const { person, username, status } = o;
    if (status === "self" || chosenIds.has(person.id)) return;
    if (status === "sent") {
      add({ ...person, pending: true });
      return;
    }
    setBusy(true);
    try {
      const result =
        status === "received"
          ? await respondRequestAction(
              initialFormState,
              form({ personId: person.id, accept: "true" }),
            )
          : await sendRequestAction(
              initialFormState,
              form({ personId: person.id }),
            );
      if (!result.ok) {
        // The Circle message stands, and no chip is added.
        setOutcome({
          kind: "message",
          text: result.message ?? MESSAGES.generic,
        });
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

  // The rows the keyboard walks: each friend match, then the person an exact lookup found.
  type Row =
    | { kind: "friend"; friend: PickerFriend }
    | { kind: "person"; outcome: Extract<Outcome, { kind: "person" }> };
  const rows: Row[] = [
    ...matches.map((friend): Row => ({ kind: "friend", friend })),
    ...(autoLookup && outcome?.kind === "person"
      ? [{ kind: "person", outcome } as Row]
      : []),
  ];
  const rowDisabled = (row: Row) =>
    row.kind === "friend"
      ? chosenIds.has(row.friend.id)
      : row.outcome.status === "self" || chosenIds.has(row.outcome.person.id);
  const firstFree = rows.findIndex((r) => !rowDisabled(r));
  const active =
    rows[activeAt] && !rowDisabled(rows[activeAt]) ? activeAt : firstFree;
  const rowId = (i: number) => `${inputId}-row-${i}`;
  const open = !full && q !== "";

  function move(step: 1 | -1) {
    if (rows.length === 0) return;
    let i = active < 0 ? (step === 1 ? -1 : 0) : active;
    for (let n = 0; n < rows.length; n += 1) {
      i = (i + step + rows.length) % rows.length;
      if (!rowDisabled(rows[i])) {
        setActiveAt(i);
        return;
      }
    }
  }

  function choose(row: Row) {
    if (row.kind === "friend")
      add({
        id: row.friend.id,
        displayName: row.friend.displayName,
        pending: false,
      });
    else void act(row.outcome);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Enter") {
      // Enter must never submit the Moment form from here.
      event.preventDefault();
      if (event.nativeEvent.isComposing || busy) return;
      if (open && active >= 0) choose(rows[active]);
    } else if (event.key === "Escape" && (query !== "" || outcome)) {
      event.preventDefault();
      event.stopPropagation();
      setQuery("");
      setOutcome(null);
    }
  }

  const hasPending = value.some((p) => p.pending);
  const bad = new Set(badIds);
  const statusLabel: Record<"none" | "sent" | "received", string> = {
    none: "Send request and tag",
    sent: "Request sent, tag until they accept",
    received: "Accept and tag",
  };

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-2" aria-label="People on this Moment">
        <li className="inline-flex min-h-11 items-center gap-2 rounded-full bg-raised py-1 pl-1.5 pr-3">
          <Avatar {...me} size={28} labelled={false} />
          <span>You</span>
        </li>
        {value.map((person) => (
          <li
            key={person.id}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-raised py-1 pl-1.5 pr-1"
          >
            <Avatar {...person} size={28} labelled={false} />
            <span className="min-w-0 max-w-40 truncate">
              {person.displayName}
            </span>
            {person.pending ? (
              <span className="text-sm text-muted">Pending</span>
            ) : null}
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
        {invitees.map((email) => (
          <li
            key={email}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-raised py-1 pl-3 pr-1"
          >
            <MailIcon className="size-5 shrink-0 text-muted" />
            <span className="min-w-0 max-w-40 truncate">{email}</span>
            <span className="text-sm text-muted">
              Invite sent when you share
            </span>
            <Button
              variant="ghost"
              iconOnly
              aria-label={`Remove the invite to ${email}`}
              onClick={() =>
                onInviteesChange?.(invitees.filter((e) => e !== email))
              }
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
        ref={input}
        id={inputId}
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? rowId(active) : undefined}
        enterKeyHint="go"
        value={query}
        placeholder="Search friends by name or username"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        disabled={full}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          setQuery(event.target.value);
          setOutcome(null);
          setActiveAt(0);
        }}
        className={cn(SOFT_CONTROL, "h-11")}
      />
      {full ? (
        <p className="text-sm text-muted">{MESSAGES.pickerFull}</p>
      ) : null}
      <p role="status" className="sr-only">
        {q === ""
          ? ""
          : `${matches.length} ${matches.length === 1 ? "friend matches" : "friends match"}`}
      </p>

      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Friends"
          className="flex flex-col overflow-hidden rounded-lg bg-raised shadow-elevation-1"
        >
          {rows.map((row, i) => {
            const disabled = rowDisabled(row);
            const rowClass = cn(
              "flex min-h-11 w-full items-center gap-3 px-3 py-1.5 text-left",
              i === active ? "bg-border" : "hover:bg-border",
              disabled && "text-muted hover:bg-transparent",
            );
            const person =
              row.kind === "friend" ? row.friend : row.outcome.person;
            return (
              <li
                key={person.id}
                id={rowId(i)}
                role="option"
                aria-selected={i === active}
                aria-disabled={disabled || undefined}
                // Keep focus in the search box, so one click picks and the next search can start at once.
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => !disabled && setActiveAt(i)}
                onClick={() => !disabled && !busy && choose(row)}
                className={cn(
                  "cursor-pointer border-b border-border last:border-b-0",
                  disabled && "cursor-default",
                )}
              >
                <span className={rowClass}>
                  <Avatar {...person} size={28} labelled={false} />
                  {row.kind === "friend" ? (
                    <>
                      <span className="min-w-0 flex-1 truncate">
                        {row.friend.displayName}{" "}
                        <span className="text-sm text-muted">
                          @{row.friend.username}
                        </span>
                      </span>
                      {disabled ? <span className="text-sm">Added</span> : null}
                    </>
                  ) : (
                    <>
                      <span className="min-w-0 flex-1 truncate">
                        {person.displayName}{" "}
                        <span className="text-sm text-muted">
                          @{row.outcome.username}
                        </span>
                      </span>
                      <span className="text-sm text-muted">
                        {row.outcome.status === "self"
                          ? "That is you."
                          : chosenIds.has(person.id)
                            ? "Added"
                            : statusLabel[
                                row.outcome.status as keyof typeof statusLabel
                              ]}
                      </span>
                    </>
                  )}
                </span>
              </li>
            );
          })}
          {autoLookup && busy ? (
            <li role="status" className="px-3 py-2 text-muted">
              Looking for @{q}…
            </li>
          ) : null}
          {!busy && outcome?.kind === "message" ? (
            <li
              role="alert"
              className="flex items-start gap-1.5 px-3 py-2 text-sm text-danger"
            >
              <AlertIcon className="mt-0.5 size-4 shrink-0" />
              <span>{outcome.text}</span>
            </li>
          ) : null}
          {rows.length === 0 && !autoLookup && !outcome ? (
            <li className="px-3 py-2 text-muted">
              No friends match. Type a full username to find someone.
            </li>
          ) : null}
        </ul>
      ) : null}

      {onInviteesChange &&
      open &&
      !busy &&
      rows.length === 0 &&
      (outcome?.kind === "message" || (!autoLookup && !outcome)) ? (
        <div className="flex flex-col gap-2 rounded-lg bg-raised px-3 py-2">
          {!mailing ? (
            <button
              type="button"
              onClick={() => {
                setMailing(true);
                // Someone who typed an address into the search keeps it.
                setEmailText(query.includes("@") ? query.trim() : "");
              }}
              className="min-h-11 text-left text-sm font-medium text-accent underline underline-offset-4"
            >
              Not on Moments yet? Invite them by email
            </button>
          ) : (
            <div className="flex flex-col gap-2">
              <label
                htmlFor={`${inputId}-email`}
                className="text-sm text-muted"
              >
                Their email address. We email them a personal invite when you
                share this Moment.
              </label>
              <div className="flex gap-2">
                <input
                  id={`${inputId}-email`}
                  type="email"
                  value={emailText}
                  placeholder="name@example.com"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={254}
                  autoFocus
                  onChange={(event) => {
                    setEmailText(event.target.value);
                    setMailNote(null);
                    setFriendEmail(null);
                  }}
                  onKeyDown={(event) => {
                    // Enter must never submit the Moment form from here.
                    if (event.key === "Enter") {
                      event.preventDefault();
                      if (!event.nativeEvent.isComposing) void addInvitee();
                    }
                  }}
                  className={cn(SOFT_CONTROL, "h-11 min-w-0 flex-1")}
                />
                <Button onClick={() => void addInvitee()} busy={mailBusy}>
                  Add
                </Button>
              </div>
              {mailNote ? (
                <p role="status" className="text-sm text-muted">
                  {mailNote}
                </p>
              ) : null}
              {friendEmail ? (
                <div>
                  <Button
                    variant="secondary"
                    onClick={() => void addFriendByMail()}
                    busy={mailBusy}
                  >
                    Add as friend
                  </Button>
                </div>
              ) : null}
              <button
                type="button"
                onClick={resetMail}
                className="min-h-11 self-start text-sm text-muted underline underline-offset-4"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      ) : null}

      {invitees.length > 0 ? (
        <p className="text-sm text-muted">
          Invite emails go out when you share.
        </p>
      ) : null}
      {hasPending ? (
        <p className="text-sm text-muted">{MESSAGES.pendingNote}</p>
      ) : null}
    </div>
  );
}
