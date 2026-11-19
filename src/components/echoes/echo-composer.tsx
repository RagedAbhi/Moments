"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { addEchoAction, prepareEchoAction } from "@/app/actions/echoes";
import { Avatar, type Person } from "@/components/ui/avatar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { AtIcon, SendIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import type { EchoPreview } from "@/lib/data/feed";
import { LIMITS } from "@/lib/data/rules";
import { MESSAGES, formerFriendLine } from "@/lib/messages";
import { useLeaveGuard } from "./leave-guard";
import {
  MentionChips,
  filterMentionable,
  type MentionFriend,
} from "./mention-chips";

export type EchoAdded = { echoCount: number; latestEchoes: EchoPreview[] };

type Prep =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; echoId: string | null; people: MentionFriend[] }
  | { state: "failed" };

/** The "@name" being typed just before the caret, if any (at the start or after a space). */
export function mentionQuery(
  text: string,
  caret: number,
): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = /(^|\s)@([^\s@]*)$/.exec(before);
  if (!match) return null;
  return { start: before.length - match[2].length - 1, query: match[2] };
}

/**
 * The one Echo field (spec 0010 AC-12 to AC-15), in the feed (`inline`) and on the Moment page (`sticky`).
 * It asks the server for its Echo id and the people to mention only when first focused. Share needs words and
 * a ready field. Typing "@" opens a list of people to mention, chosen people become chips. A repeat share with
 * the same Echo id makes one Echo (the server decides). Nothing the person typed is ever logged.
 */
export function EchoComposer({
  momentId,
  authorName,
  variant,
  onAdded,
  onGone,
  focusToken = 0,
}: {
  momentId: string;
  authorName: string;
  variant: "inline" | "sticky";
  onAdded: (preview: EchoAdded) => void;
  onGone?: () => void;
  /** Changes when the post's Echo button is pressed: focuses the field. */
  focusToken?: number;
}) {
  const { show } = useToast();
  const textId = useId();
  const hintId = useId();
  const listId = useId();
  const root = useRef<HTMLFormElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const sending = useRef(false);
  const asked = useRef(false);

  const [prep, setPrep] = useState<Prep>({ state: "idle" });
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [mentions, setMentions] = useState<Person[]>([]);
  const [listOpen, setListOpen] = useState(true);
  const [active, setActive] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [badIds, setBadIds] = useState<string[]>([]);
  const [signedOut, setSignedOut] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const words = text.trim();
  useLeaveGuard(words !== "" || mentions.length > 0);

  // Grow with the words, up to 6 lines.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [text]);

  // Escape or a click outside closes the list.
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node))
        setListOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  useEffect(() => {
    if (focusToken > 0) area.current?.focus();
  }, [focusToken]);

  function prepare() {
    if (asked.current && prep.state !== "failed") return;
    asked.current = true;
    setPrep({ state: "loading" });
    prepareEchoAction(momentId)
      .then((result) => {
        if (result.status === "ok") {
          setPrep({
            state: "ready",
            echoId: result.echoId,
            people: result.people,
          });
        } else if (result.status === "gone") {
          setBlocked(MESSAGES.momentGone);
          onGone?.();
        } else if (result.status === "signed_out") {
          setSignedOut(true);
          setPrep({ state: "failed" });
        } else {
          setMessage(result.message);
          setPrep({ state: "failed" });
        }
      })
      .catch(() => {
        setMessage(MESSAGES.prepareFailed);
        setPrep({ state: "failed" });
      });
  }

  const people = prep.state === "ready" ? prep.people : [];
  const echoId = prep.state === "ready" ? prep.echoId : null;
  const trigger = mentionQuery(text, caret);
  const showList = trigger !== null && listOpen && prep.state === "ready";
  const matches = trigger
    ? filterMentionable(people, trigger.query, mentions)
    : [];
  const full = mentions.length >= LIMITS.mentionsMax;
  const activeIndex = Math.min(active, Math.max(0, matches.length - 1));

  function choose(person: MentionFriend) {
    if (!trigger || full) return;
    const next =
      text.slice(0, trigger.start) +
      text.slice(trigger.start + 1 + trigger.query.length);
    setText(next);
    setCaret(trigger.start);
    setMentions((m) => [
      ...m,
      { id: person.id, displayName: person.displayName },
    ]);
    setActive(0);
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(trigger.start, trigger.start);
    });
  }

  const left = LIMITS.echoTextMax - words.length;
  const tooLong = left < 0;
  const waiting =
    prep.state === "loading" || prep.state === "idle"
      ? prep.state === "loading"
        ? MESSAGES.composerNotReady
        : MESSAGES.echoNeedsWords
      : tooLong
        ? MESSAGES.echoTooLong
        : words === ""
          ? MESSAGES.echoNeedsWords
          : null;
  const shareBlocked = Boolean(waiting) || !echoId || prep.state !== "ready";
  const shownError = tooLong ? MESSAGES.echoTooLong : fieldError;

  function share() {
    if (sending.current || shareBlocked || !echoId) return;
    sending.current = true;
    setMessage(null);
    setFieldError(null);
    setBadIds([]);
    startTransition(async () => {
      try {
        const result = await addEchoAction({
          momentId,
          id: echoId,
          text,
          mentionIds: mentions.map((p) => p.id),
        });
        if (result.status === "signed_out") {
          setSignedOut(true);
        } else if (result.status === "gone") {
          setBlocked(MESSAGES.momentGone);
          onGone?.();
        } else if (result.status === "error") {
          setSignedOut(false);
          setMessage(result.message);
          setFieldError(result.fields?.text ?? null);
          setBadIds(result.badPeople ?? []);
        } else {
          setSignedOut(false);
          setText("");
          setMentions([]);
          setCaret(0);
          if (result.nextId) {
            setPrep((p) =>
              p.state === "ready" ? { ...p, echoId: result.nextId } : p,
            );
          } else {
            // No next id: the Moment just reached its cap, or this person lost the right to add.
            setBlocked(
              result.preview.echoCount >= LIMITS.echoesPerMomentMax
                ? MESSAGES.echoFull
                : formerFriendLine(authorName),
            );
          }
          show({
            message: MESSAGES.echoAdded,
            tone: "success",
            id: "echo-added",
          });
          onAdded(result.preview);
        }
      } catch (error) {
        // Next throws this when the reply was an HTML page, which means the session ended.
        if (
          error instanceof Error &&
          /unexpected response/i.test(error.message)
        )
          setSignedOut(true);
        else {
          console.error(
            "echo failed",
            error instanceof Error
              ? `${error.name}: ${error.message}`
              : "unknown",
          );
          setMessage(MESSAGES.echoShareFailed);
        }
      } finally {
        sending.current = false;
      }
    });
  }

  // The @ button: starts a mention at the end of the words, which opens the list of people.
  function mentionSomeone() {
    const next = text === "" || /\s$/.test(text) ? `${text}@` : `${text} @`;
    setText(next);
    setCaret(next.length);
    setListOpen(true);
    setActive(0);
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(next.length, next.length);
    });
  }

  if (blocked) {
    return (
      <p
        className={cn(
          "text-sm text-muted",
          variant === "sticky" &&
            "border-t border-border bg-background px-4 py-3",
        )}
      >
        {blocked}
      </p>
    );
  }

  return (
    <form
      ref={root}
      aria-label="Add an Echo"
      onSubmit={(event) => {
        event.preventDefault();
        share();
      }}
      className={cn(
        "flex flex-col gap-1",
        variant === "sticky" &&
          "sticky bottom-[var(--kb-inset,0px)] z-20 mt-auto bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur md:px-0 md:pb-3",
      )}
    >
      <MentionChips value={mentions} onChange={setMentions} badIds={badIds} />

      <div className="relative flex items-end gap-1 rounded-[26px] bg-raised py-1 pl-4 pr-1 ring-1 ring-border focus-within:ring-2 focus-within:ring-accent">
        <label htmlFor={textId} className="sr-only">
          Add an Echo
        </label>
        <textarea
          ref={area}
          id={textId}
          value={text}
          rows={1}
          placeholder="Add an Echo"
          role="combobox"
          aria-expanded={showList}
          aria-controls={showList ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={
            showList && matches[activeIndex]
              ? `${listId}-${activeIndex}`
              : undefined
          }
          aria-describedby={hintId}
          aria-invalid={shownError ? true : undefined}
          onFocus={prepare}
          onChange={(event) => {
            setText(event.target.value);
            setCaret(event.target.selectionStart);
            setFieldError(null);
            setListOpen(true);
            setActive(0);
          }}
          onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
          onKeyDown={(event) => {
            if (showList) {
              if (event.key === "ArrowDown" && matches.length > 0) {
                event.preventDefault();
                setActive((activeIndex + 1) % matches.length);
                return;
              }
              if (event.key === "ArrowUp" && matches.length > 0) {
                event.preventDefault();
                setActive((activeIndex - 1 + matches.length) % matches.length);
                return;
              }
              if (
                event.key === "Enter" &&
                !event.ctrlKey &&
                !event.metaKey &&
                matches[activeIndex] &&
                !full
              ) {
                event.preventDefault();
                choose(matches[activeIndex]);
                return;
              }
              if (event.key === "Escape") {
                event.preventDefault();
                setListOpen(false);
                return;
              }
            }
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              share();
            }
          }}
          className="max-h-36 min-h-11 w-full resize-none bg-transparent py-2.5 text-base text-foreground placeholder:text-muted focus-visible:outline-none"
        />
        <Button
          type="button"
          variant="ghost"
          iconOnly
          aria-label="Mention someone"
          disabled={full || pending}
          onClick={mentionSomeone}
          className="shrink-0 rounded-full"
        >
          <AtIcon className="size-5" />
        </Button>
        <Button
          type="submit"
          iconOnly
          aria-label={pending ? "Sharing…" : "Share"}
          busy={pending}
          disabled={shareBlocked}
          className="shrink-0 rounded-full"
        >
          {pending ? null : <SendIcon className="size-5" />}
        </Button>

        {showList ? (
          <ul
            id={listId}
            role="listbox"
            aria-label="People to mention"
            className="absolute bottom-full left-0 right-0 mb-1 flex max-h-60 flex-col overflow-auto rounded-md border border-border-strong bg-card shadow-elevation-2"
          >
            {full ? (
              <li
                role="option"
                aria-disabled="true"
                aria-selected="false"
                className="px-3 py-2 text-muted"
              >
                {MESSAGES.echoTooManyMentions}
              </li>
            ) : people.length === 0 ? (
              <li
                role="option"
                aria-disabled="true"
                aria-selected="false"
                className="px-3 py-2 text-muted"
              >
                {MESSAGES.noOneToMention}
              </li>
            ) : matches.length === 0 ? (
              <li
                role="option"
                aria-disabled="true"
                aria-selected="false"
                className="px-3 py-2 text-muted"
              >
                No one matches.
              </li>
            ) : (
              matches.map((friend, i) => (
                <li
                  key={friend.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === activeIndex}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    choose(friend);
                  }}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1.5",
                    i === activeIndex && "bg-border",
                  )}
                >
                  <Avatar {...friend} size={28} labelled={false} />
                  <span className="min-w-0 flex-1 truncate">
                    {friend.displayName}{" "}
                    <span className="text-sm text-muted">
                      @{friend.username}
                    </span>
                  </span>
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>

      <div id={hintId} className="flex flex-col gap-1 px-4 text-sm">
        {left <= 200 ? (
          <p className={tooLong ? "text-danger" : "text-muted"}>
            {tooLong
              ? `${-left} characters over the limit.`
              : `${left} characters left.`}
          </p>
        ) : null}
        {mentions.length > 0 ? (
          <p className="text-muted">
            Mentioned people can read this whole Moment, including its photos
            and Echoes.
          </p>
        ) : null}
        <p role="status" className="text-muted empty:h-0">
          {!tooLong && waiting && prep.state !== "idle" ? waiting : ""}
        </p>
      </div>

      {shownError ? (
        <p role="alert" className="text-sm text-danger">
          {shownError}
        </p>
      ) : null}

      {prep.state === "failed" && !signedOut ? (
        <Banner
          tone="danger"
          action={
            <Button variant="secondary" onClick={prepare}>
              Try again
            </Button>
          }
        >
          {message ?? MESSAGES.prepareFailed}
        </Banner>
      ) : signedOut ? (
        <Banner
          tone="danger"
          action={
            <a
              href="/sign-in?expired=1"
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4"
            >
              Sign in
            </a>
          }
        >
          You were signed out. Sign in in a new tab, then press Share again.
          Nothing you typed is lost.
        </Banner>
      ) : message && message !== shownError ? (
        <Banner tone="danger">{message}</Banner>
      ) : null}
    </form>
  );
}
