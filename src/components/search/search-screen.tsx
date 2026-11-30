"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { PersonResultRow } from "@/components/circle/circle-search";
import { InviteByEmail } from "@/components/circle/invite-by-email";
import { useSheet } from "@/components/shell/sheet";
import { Avatar } from "@/components/ui/avatar";
import {
  ClockIcon,
  CloseIcon,
  PinIcon,
  SearchIcon,
} from "@/components/ui/icons";
import { Photo } from "@/components/ui/photo";
import { WordsTile } from "@/components/ui/words-tile";
import type { SearchResult } from "@/lib/data/search";
import { formatEventDate } from "@/lib/event-date";

// Design test (album look): one search for Moments, places and people. Recent searches live only in this browser,
// keyed to your account. Results come from /api/search after a short pause, and a newer search cancels the older.

const MIN_CHARS = 2;
const PAUSE_MS = 250;
const RECENT_MAX = 5;

type Outcome = {
  q: string;
  kind: "ok" | "throttled" | "error";
  data?: SearchResult;
};

function readRecent(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list)
      ? list
          .filter((x): x is string => typeof x === "string")
          .slice(0, RECENT_MAX)
      : [];
  } catch {
    return [];
  }
}

function writeRecent(key: string, list: string[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Private mode or storage blocked: recent searches just are not kept.
  }
}

const LABEL = "font-sans text-label font-medium uppercase text-muted";
const ROW =
  "press flex w-full items-center gap-3 py-2 text-left hover:bg-raised/40";

export function SearchScreen({ viewerId }: { viewerId: string }) {
  const sheet = useSheet();
  const router = useRouter();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const recentKey = `moments:recent:${viewerId}`;
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Spec 0020 AC-1: the search the "Invite by email" box was opened for. A new search closes it.
  const [invitingFor, setInvitingFor] = useState<string | null>(null);
  const q = query.trim();
  const active = q.length >= MIN_CHARS;

  useEffect(() => {
    // The browser's own list, read after mount (it does not exist on the server).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable in the browser
    setRecent(readRecent(recentKey));
    input.current?.focus({ preventScroll: true });
  }, [recentKey]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (res.status === 429) return setOutcome({ q, kind: "throttled" });
        if (!res.ok) return setOutcome({ q, kind: "error" });
        setOutcome({ q, kind: "ok", data: (await res.json()) as SearchResult });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        setOutcome({ q, kind: "error" });
      }
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, active]);

  const remember = (text: string) => {
    const t = text.trim();
    if (t.length < MIN_CHARS) return;
    const next = [
      t,
      ...recent.filter((r) => r.toLowerCase() !== t.toLowerCase()),
    ].slice(0, RECENT_MAX);
    setRecent(next);
    writeRecent(recentKey, next);
  };

  const forget = (text: string) => {
    const next = recent.filter((r) => r !== text);
    setRecent(next);
    writeRecent(recentKey, next);
  };

  const cancel = () => {
    if (sheet) sheet.close();
    else router.back();
  };

  const shown = active && outcome ? outcome : null;
  const settled = shown?.q === q;
  const data = shown?.kind === "ok" ? shown.data : undefined;
  const empty =
    settled &&
    data &&
    data.moments.length + data.places.length + data.people.length === 0;

  return (
    <div className="flex min-h-full flex-col">
      <div
        role="search"
        className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-background py-2.5 pl-4 pr-2"
      >
        <label
          htmlFor={inputId}
          className="glass flex h-10 flex-1 items-center gap-2 rounded-full px-4"
        >
          <SearchIcon className="size-4 shrink-0 text-muted" />
          <span className="sr-only">Search Moments, places and people</span>
          <input
            ref={input}
            id={inputId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") remember(query);
            }}
            placeholder="Moments, places, people"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
            maxLength={100}
            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                input.current?.focus();
              }}
              className="-mr-1 inline-flex size-7 items-center justify-center text-muted"
            >
              <CloseIcon className="size-3.5" />
            </button>
          ) : null}
        </label>
        <button
          type="button"
          onClick={cancel}
          className="press min-h-11 px-2 text-sm"
        >
          Cancel
        </button>
      </div>

      <div className="flex flex-col gap-6 px-4 pb-10 pt-4">
        {!active ? (
          recent.length > 0 ? (
            <section>
              <div className="flex items-baseline justify-between pb-1">
                <h2 className={LABEL}>Recent</h2>
                <button
                  type="button"
                  onClick={() => {
                    setRecent([]);
                    writeRecent(recentKey, []);
                  }}
                  className="min-h-8 text-xs text-muted hover:text-foreground"
                >
                  Clear
                </button>
              </div>
              <ul>
                {recent.map((r) => (
                  <li key={r} className="flex items-center gap-3">
                    <ClockIcon className="size-4 shrink-0 text-muted" />
                    <button
                      type="button"
                      onClick={() => setQuery(r)}
                      className="min-h-10 flex-1 text-left text-sm"
                    >
                      {r}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${r}`}
                      onClick={() => forget(r)}
                      className="inline-flex size-9 items-center justify-center text-muted"
                    >
                      <CloseIcon className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <p className="pt-6 text-center text-sm text-muted">
              Search your Moments by title, words, place, month or year, and
              find people by any part of their name.
            </p>
          )
        ) : (
          <>
            <p role="status" aria-live="polite" className="sr-only">
              {!settled
                ? "Searching…"
                : shown?.kind === "throttled"
                  ? "Slow down a little and try again soon."
                  : shown?.kind === "error"
                    ? "Could not search. Try again."
                    : empty
                      ? "Nothing found."
                      : "Results updated."}
            </p>
            {settled && shown?.kind !== "ok" ? (
              <p className="pt-4 text-center text-sm text-muted">
                {shown?.kind === "throttled"
                  ? "Slow down a little and try again soon."
                  : "Could not search. Try again."}
              </p>
            ) : null}

            {data && data.moments.length > 0 ? (
              <section>
                <h2 className={`${LABEL} pb-1`}>Moments</h2>
                <ul>
                  {data.moments.map((m) => (
                    <li key={m.id}>
                      <Link
                        href={`/moments/${m.id}`}
                        transitionTypes={["nav-forward"]}
                        onClick={() => remember(query)}
                        className={ROW}
                      >
                        <span className="relative size-11 shrink-0 overflow-hidden rounded-photo bg-raised">
                          {m.cover ? (
                            <Photo
                              src={m.cover}
                              alt=""
                              seed={m.id}
                              fit="fill"
                            />
                          ) : (
                            <WordsTile className="text-base" />
                          )}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate font-serif text-sm font-semibold">
                            {m.title}
                          </span>
                          <span className="truncate text-xs text-muted">
                            {m.place ? `${m.place} · ` : ""}
                            {formatEventDate(m.eventDate)}
                          </span>
                          {m.echo ? (
                            <span className="truncate text-xs text-muted">
                              <span className="font-medium text-foreground/80">
                                {m.echo.author}:
                              </span>{" "}
                              {m.echo.text}
                            </span>
                          ) : null}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {data && data.places.length > 0 ? (
              <section>
                <h2 className={`${LABEL} pb-1`}>Places</h2>
                <ul>
                  {data.places.map((p) => (
                    <li key={p.name}>
                      <button
                        type="button"
                        onClick={() => {
                          setQuery(p.name);
                          remember(p.name);
                        }}
                        className={ROW}
                      >
                        <PinIcon className="size-4 shrink-0 text-muted" />
                        <span className="flex-1 truncate text-sm">
                          {p.name}
                        </span>
                        <span className="text-xs text-muted">
                          {p.count} {p.count === 1 ? "Moment" : "Moments"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {data && data.people.length > 0 ? (
              <section>
                <h2 className={`${LABEL} pb-1`}>People</h2>
                <ul>
                  {data.people.map((p) =>
                    // Someone not in your Circle has no profile to open, so the row offers Add as friend (or Cancel,
                    // or Accept) instead of a link that would lead nowhere.
                    p.status !== "accepted" ? (
                      <PersonResultRow key={p.id} person={p} />
                    ) : (
                      <li key={p.id}>
                        <Link
                          href={`/people/${p.id}`}
                          transitionTypes={["nav-forward"]}
                          onClick={() => remember(query)}
                          className={ROW}
                        >
                          <Avatar
                            id={p.id}
                            displayName={p.displayName}
                            size={28}
                            labelled={false}
                          />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-sm">
                              {p.displayName}
                            </span>
                            <span className="truncate text-xs text-muted">
                              @{p.username}
                              {p.status === "accepted"
                                ? " · In your Circle"
                                : p.status === "sent"
                                  ? " · Request sent"
                                  : p.status === "received"
                                    ? " · Asked to join your Circle"
                                    : ""}
                            </span>
                          </span>
                        </Link>
                      </li>
                    ),
                  )}
                </ul>
              </section>
            ) : null}

            {empty ? (
              <p className="pt-4 text-center text-sm text-muted">
                Nothing matches “{q}”. Try a place, a name, a month or a year.
              </p>
            ) : null}

            {/* Spec 0020 AC-1: someone who is not here yet can be invited by email from any finished search, also when
                something matched, because the match may not be who was meant. */}
            {settled && data ? (
              <div className="flex flex-col items-center gap-3 pt-4">
                {invitingFor === q ? (
                  <div className="flex w-full flex-col gap-2">
                    <p className="text-center text-sm text-muted">
                      We will email them a personal invite from you.
                    </p>
                    <InviteByEmail autoFocus />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setInvitingFor(q)}
                    className="min-h-11 text-sm font-medium text-accent underline underline-offset-4"
                  >
                    {empty
                      ? "Looking for someone who is not here yet? Invite them by email"
                      : "Not who you were looking for? Invite them by email"}
                  </button>
                )}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
