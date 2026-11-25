"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import {
  cancelRequestAction,
  respondRequestAction,
  sendRequestAction,
} from "@/app/actions/circle";
import { Avatar } from "@/components/ui/avatar";
import { SearchIcon } from "@/components/ui/icons";
import type { PersonResult } from "@/lib/data/friends";
import type { PersonStatus } from "@/lib/form-state";
import { InviteByEmail } from "./invite-by-email";
import { ROW_NAME, ROW_SUB, SMALL_FILLED, SMALL_TEXT } from "./small-buttons";
import { useCircleAction } from "./use-circle-action";

// Spec 0016 AC-8, AC-9, AC-16. One search box. After a pause of 300ms it asks /api/people/search for usernames that
// start with what you typed, and cancels the call if you type again. Fewer than 2 characters shows nothing.

const MIN_CHARS = 2;
const PAUSE_MS = 300;

// The top bar's search button asks for the box to be focused. The box may already be on screen (the Hearth and Circle
// pager keeps both pages), or mount only after the navigation, so the ask is both an event and a pending flag.
const FOCUS_EVENT = "moments:circle-search";
let focusPending = false;

export function requestCircleSearchFocus() {
  focusPending = true;
  window.dispatchEvent(new Event(FOCUS_EVENT));
}

/** Focus the box once it can take focus: during the pager's slide the Circle page is inert, so keep trying briefly. */
function focusWhenReady(input: HTMLInputElement) {
  let tries = 0;
  const attempt = () => {
    input.focus({ preventScroll: true });
    if (document.activeElement === input) focusPending = false;
    else if (++tries < 20) timer = window.setTimeout(attempt, 75);
    else focusPending = false;
  };
  let timer = window.setTimeout(attempt, 0);
  return () => window.clearTimeout(timer);
}

type Outcome = {
  q: string;
  kind: "ok" | "throttled" | "error";
  people: PersonResult[];
};

export function CircleSearch() {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  // Spec 0020 AC-1: the "Invite by email" box under a search that found no one.
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    let cancel = () => {};
    const focus = () => {
      cancel();
      if (inputRef.current) cancel = focusWhenReady(inputRef.current);
    };
    if (focusPending) focus();
    window.addEventListener(FOCUS_EVENT, focus);
    return () => {
      cancel();
      window.removeEventListener(FOCUS_EVENT, focus);
    };
  }, []);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const q = query.trim().toLowerCase();
  const active = q.length >= MIN_CHARS;

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/people/search?q=${encodeURIComponent(q)}`,
          { signal: controller.signal },
        );
        if (res.status === 429)
          return setOutcome({ q, kind: "throttled", people: [] });
        if (!res.ok) return setOutcome({ q, kind: "error", people: [] });
        const body = (await res.json()) as { people: PersonResult[] };
        setOutcome({ q, kind: "ok", people: body.people });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        setOutcome({ q, kind: "error", people: [] });
      }
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, active]);

  // Results belong to the last answered query. While the next one is on its way they stay, so the list does not flicker.
  const shown = active && outcome ? outcome : null;
  const settled = shown?.q === q;

  let status = "";
  if (active && !settled) status = "Searching…";
  else if (shown?.kind === "throttled")
    status = "Slow down a little and try again soon.";
  else if (shown?.kind === "error") status = "Could not search. Try again.";
  else if (shown) {
    const n = shown.people.length;
    status =
      n === 0
        ? "No one found with that username."
        : `${n} ${n === 1 ? "person" : "people"} found`;
  }
  const none = settled && shown?.kind === "ok" && shown.people.length === 0;
  // The invite option stays when something matched too, because the match may not be who was meant (spec 0020 AC-1).
  const canInvite = settled && shown?.kind === "ok";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="sr-only">
          Find people by username
        </label>
        <div className="relative">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute left-4 top-1/2 z-10 size-4 -translate-y-1/2 text-muted"
          />
          <input
            ref={inputRef}
            id={inputId}
            type="search"
            role="searchbox"
            name="q"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
            maxLength={24}
            placeholder="Find people by username"
            aria-describedby={`${inputId}-status`}
            className="glass h-11 w-full rounded-full pl-10 pr-4 text-sm text-foreground outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-border-strong [&::-webkit-search-cancel-button]:hidden"
          />
        </div>
      </div>

      <p
        id={`${inputId}-status`}
        role="status"
        aria-live="polite"
        className="min-h-4 text-xs text-muted empty:hidden"
      >
        {status}
        {canInvite ? (
          <>
            {" "}
            <button
              type="button"
              onClick={() => setInviting(true)}
              className="font-medium text-accent underline underline-offset-4"
            >
              {none ? "Invite by email" : "Not who you wanted? Invite by email"}
            </button>
          </>
        ) : null}
      </p>

      {canInvite && inviting ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted">
            We will email them a personal invite from you.
          </p>
          <InviteByEmail autoFocus />
        </div>
      ) : null}

      {shown && shown.people.length > 0 ? (
        <ul className="divide-y divide-border">
          {shown.people.map((person) => (
            <PersonResultRow key={person.id} person={person} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** One person found by a search: a link for a friend, otherwise the right action (Add, Cancel, Accept). Also used by the Search sheet. */
export function PersonResultRow({ person }: { person: PersonResult }) {
  const [status, setStatus] = useState<PersonStatus>(person.status);
  const onResult = (result: { status?: PersonStatus }) => {
    if (result.status) setStatus(result.status);
  };

  const who = (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      <Avatar
        id={person.id}
        displayName={person.displayName}
        size={32}
        labelled={false}
      />
      <span className="min-w-0">
        <span className={ROW_NAME}>{person.displayName}</span>
        <span className={ROW_SUB}>@{person.username}</span>
      </span>
    </span>
  );

  if (status === "accepted") {
    return (
      <li>
        <Link
          href={`/people/${person.id}`}
          transitionTypes={["nav-forward"]}
          className="press flex min-h-14 items-center gap-3 py-2.5 transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:text-accent"
        >
          {who}
          <span className="shrink-0 text-xs text-muted">In your Circle</span>
        </Link>
      </li>
    );
  }

  return (
    <li className="flex min-h-14 flex-wrap items-center gap-3 py-2.5">
      {who}
      <ResultAction person={person} status={status} onResult={onResult} />
    </li>
  );
}

function ResultAction({
  person,
  status,
  onResult,
}: {
  person: PersonResult;
  status: PersonStatus;
  onResult: (result: { status?: PersonStatus }) => void;
}) {
  const [, send, sending] = useCircleAction(sendRequestAction, { onResult });
  const [, cancel, cancelling] = useCircleAction(cancelRequestAction, {
    onResult,
  });
  const [, accept, accepting] = useCircleAction(respondRequestAction, {
    onResult,
  });
  const hidden = <input type="hidden" name="personId" value={person.id} />;

  switch (status) {
    case "sent":
      return (
        <form action={cancel} className="flex items-center gap-1">
          {hidden}
          <span className="text-xs text-muted">Request sent</span>
          <button
            type="submit"
            disabled={cancelling}
            aria-busy={cancelling || undefined}
            aria-label={`Cancel request to ${person.displayName}`}
            className={SMALL_TEXT}
          >
            {cancelling ? "Cancelling…" : "Cancel"}
          </button>
        </form>
      );
    case "received":
      return (
        <form action={accept} className="flex items-center gap-2">
          {hidden}
          <input type="hidden" name="accept" value="true" />
          <span className="text-xs text-muted">They asked you</span>
          <button
            type="submit"
            disabled={accepting}
            aria-busy={accepting || undefined}
            aria-label={`Accept ${person.displayName}`}
            className={SMALL_FILLED}
          >
            {accepting ? "Accepting…" : "Accept"}
          </button>
        </form>
      );
    default:
      return (
        <form action={send}>
          {hidden}
          <button
            type="submit"
            disabled={sending}
            aria-busy={sending || undefined}
            aria-label={`Add ${person.displayName} as a friend`}
            className={SMALL_FILLED}
          >
            {sending ? "Adding…" : "Add as friend"}
          </button>
        </form>
      );
  }
}
