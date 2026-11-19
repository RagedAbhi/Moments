"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createMomentAction, type CreateResult } from "@/app/actions/moments";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { HideChrome } from "@/components/shell/hide-chrome";
import { Avatar } from "@/components/ui/avatar";
import {
  ArrowLeftIcon,
  CalendarIcon,
  CloseIcon,
  LockIcon,
  PinIcon,
  PlusIcon,
  SendIcon,
} from "@/components/ui/icons";
import { MomentDateField } from "@/components/ui/moment-date-field";
import { cn } from "@/lib/cn";
import { LIMITS } from "@/lib/data/rules";
import {
  formatEventDate,
  precisionNote,
  toEventDate,
  type DateParts,
} from "@/lib/event-date";
import { MESSAGES } from "@/lib/messages";
import { PeoplePicker, type Chosen, type PickerFriend } from "./people-picker";
import { PhotoArea, splitPhotos, useFileDrop } from "./photo-area";
import { usePhotoUploads } from "./use-photo-uploads";

// New Moment as one screen (spec 0014, replacing the two steps of spec 0006): the photo area on the left, the
// title, caption, who was there, place and date on the right, and Share in a bar that sticks to the bottom.

type Status = "idle" | "sharing" | "shared";

const sameDate = (a: DateParts, b: DateParts) =>
  a.year === b.year && a.month === b.month && a.day === b.day;

/** The person's own day, read from the device clock. Never called during the server render. */
function todayParts(): DateParts {
  const now = new Date();
  return {
    year: String(now.getFullYear()),
    month: String(now.getMonth() + 1),
    day: String(now.getDate()),
  };
}

export function NewMoment({
  momentId: initialId,
  token: initialToken,
  me,
  friends,
}: {
  momentId: string;
  token: string;
  me: { id: string; displayName: string };
  friends: PickerFriend[];
}) {
  const router = useRouter();
  // The page can re-render with a new id (the Circle actions refresh the tree). This Moment keeps
  // the id and token it started with, so photos already uploaded stay attached to it.
  const [{ momentId, token }] = useState({
    momentId: initialId,
    token: initialToken,
  });
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [story, setStory] = useState("");
  const [place, setPlace] = useState("");
  const [people, setPeople] = useState<Chosen[]>([]);
  const [badIds, setBadIds] = useState<string[]>([]);
  // Read from the device clock after the page mounts (spec 0006 AC-6). Until then the row is a placeholder.
  const [date, setDate] = useState<DateParts | null>(null);
  const [startDate, setStartDate] = useState<DateParts | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [panel, setPanel] = useState<"who" | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [, startTransition] = useTransition();
  const sending = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const banner = useRef<HTMLDivElement>(null);
  const photos = usePhotoUploads({ momentId, token });

  const sharing = status === "sharing";

  // AC-6: a file dropped anywhere on the page is added as a photo and never opened by the browser.
  const dragging = useFileDrop(
    (files) => {
      const { photos: picked, rejected } = splitPhotos(files);
      photos.add(picked, { rejected });
    },
    sharing || dateOpen || confirmCancel,
  );

  useEffect(() => {
    const today = todayParts();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the browser's own day must be read after mount, never during the server render
    setDate(today);
    setStartDate(today);
  }, []);

  const dirty =
    photos.tiles.length > 0 ||
    title !== "" ||
    story !== "" ||
    place !== "" ||
    people.length > 0 ||
    (date !== null && startDate !== null && !sameDate(date, startDate));

  // Spec 0006 AC-19: closing the tab or reloading asks first. A successful share does not.
  useEffect(() => {
    if (!dirty || status === "shared") return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty, status]);

  // AC-12: a refusal that is not about one field shows in a banner that is scrolled into view and focused.
  useEffect(() => {
    if (message || signedOut) {
      banner.current?.scrollIntoView?.({ block: "nearest" });
      banner.current?.focus();
    }
  }, [message, signedOut]);

  // AC-3, AC-12: nothing is cut silently. Over the limit shows a message and blocks Share.
  const errors: Record<string, string> = {};
  if (title.trim().length > LIMITS.titleMax)
    errors.title = `Use ${LIMITS.titleMax} characters or fewer.`;
  if (story.length > LIMITS.storyMax)
    errors.story = `Use ${LIMITS.storyMax} characters or fewer.`;
  if (place.trim().length > LIMITS.placeMax)
    errors.place = `Use ${LIMITS.placeMax} characters or fewer.`;
  const shown = { ...fields, ...errors };
  const eventDate = date ? toEventDate(date) : null;

  // AC-2: at least a photo, a title or a caption.
  const hasContent =
    photos.tiles.length > 0 || title.trim() !== "" || story.trim() !== "";

  // The reason Share cannot be pressed yet, in words (AC-9), in this order.
  const waiting = !hasContent
    ? MESSAGES.momentEmpty
    : Object.keys(errors).length > 0
      ? "Fix the fields above to share."
      : date === null
        ? "Share is waiting for today's date."
        : eventDate === null
          ? "Enter a year from 1850 to 2100 to share."
          : photos.failed > 0
            ? "Share is waiting: retry or remove the photo that failed."
            : photos.pending > 0
              ? "Share is waiting for your photos to finish."
              : null;

  function share() {
    if (
      sending.current ||
      status === "sharing" ||
      waiting !== null ||
      eventDate === null ||
      !date
    )
      return;
    sending.current = true;
    setStatus("sharing");
    setMessage(null);
    setFields({});
    setBadIds([]);
    startTransition(async () => {
      let result: CreateResult | undefined;
      let failed = false;
      try {
        result = await createMomentAction({
          id: momentId,
          token,
          title,
          year: date.year,
          month: date.month,
          day: date.day,
          story,
          place,
          companionIds: people.map((p) => p.id),
          keepsakes: photos.tiles.map((t) => ({
            key: t.key!,
            thumbKey: t.thumbKey!,
            width: t.width!,
            height: t.height!,
            bytes: t.bytes!,
          })),
        });
      } catch (error) {
        // A successful share ends in redirect(), which surfaces here as a NEXT_REDIRECT error whose
        // digest holds the address. That is success, so follow it and show nothing.
        const digest = (error as { digest?: unknown })?.digest;
        if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT;")) {
          const target = digest.split(";")[2];
          sending.current = false;
          setStatus("shared");
          if (target?.startsWith("/")) router.push(target);
          return;
        }
        // Next throws this when the reply was an HTML page, which means the session ended (spec 0006 AC-18).
        const html =
          error instanceof Error && /unexpected response/i.test(error.message);
        if (html) result = { status: "signed_out" };
        else {
          // Type and message only: never the token, links or what the person typed.
          console.error(
            "share failed",
            error instanceof Error
              ? `${error.name}: ${error.message}`
              : "unknown",
          );
          setMessage("Could not share. Check your connection and try again.");
          failed = true;
        }
      }
      // A success redirects, so only failures come back here.
      sending.current = false;
      if (result?.status === "signed_out") {
        setSignedOut(true);
      } else if (result?.status === "error") {
        setSignedOut(false);
        // A refusal about fields shows under them; the banner carries the rest (AC-12).
        const fieldRefusal =
          result.fields &&
          Object.keys(result.fields).length > 0 &&
          result.message === MESSAGES.momentInvalid;
        setMessage(fieldRefusal ? null : result.message);
        setFields(result.fields ?? {});
        setBadIds(result.badPeople ?? []);
        if (
          result.photoIndex !== undefined &&
          result.message.startsWith("Photo ")
        ) {
          photos.markMissing(result.photoIndex, result.message);
        }
      }
      // No result and no failure means the action redirected: the Moment is shared.
      setStatus(result || failed ? "idle" : "shared");
    });
  }

  function leave() {
    if (dirty) setConfirmCancel(true);
    else router.push("/");
  }

  const partial = precisionNote(eventDate);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        share();
      }}
      className="flex flex-col gap-6 max-md:min-h-[calc(100dvh-max(0.5rem,env(safe-area-inset-top)))]"
    >
      {/* Spec 0014 AC-10: on phones the Share bar replaces the tab bar on this screen. */}
      <HideChrome />
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Choose photos"
        onChange={(event) => {
          photos.add([...(event.target.files ?? [])]);
          // Choosing the same file again must still fire a change.
          event.target.value = "";
        }}
      />

      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Cancel"
          onClick={leave}
          disabled={sharing}
          className="press -ml-2 inline-flex size-11 items-center justify-center rounded-full text-foreground hover:bg-raised disabled:opacity-50"
        >
          <ArrowLeftIcon className="size-5" />
        </button>
        <h1 className="text-h1">New Moment</h1>
      </div>

      {signedOut || message ? (
        <div ref={banner} tabIndex={-1} className="scroll-mt-24 outline-none">
          {signedOut ? (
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
          ) : (
            <Banner tone="danger">{message}</Banner>
          )}
        </div>
      ) : null}

      <fieldset
        disabled={sharing}
        className="mx-auto flex w-full min-w-0 max-w-xl flex-col gap-4"
      >
        <legend className="sr-only">Your Moment</legend>

        {photos.tiles.length > 0 ? (
          <PhotoArea
            tiles={photos.tiles}
            selectedUid={selectedUid}
            notice={photos.notice}
            dragging={dragging}
            disabled={sharing}
            onSelect={setSelectedUid}
            onAdd={() => fileInput.current?.click()}
            onRetry={photos.retry}
            onRemove={photos.remove}
            onReorder={photos.reorder}
          />
        ) : (
          <>
            <button
              type="button"
              aria-label="Add photos"
              onClick={() => fileInput.current?.click()}
              className="press mx-auto flex h-36 w-11/12 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-border-strong bg-card text-sm text-muted hover:bg-raised"
            >
              <PlusIcon className="size-6" />
              Add photos
            </button>
            {dragging || photos.notice ? (
              <p
                role="status"
                className={cn(
                  "text-sm",
                  dragging ? "font-medium text-foreground" : "text-muted",
                )}
              >
                {dragging ? "Drop to add photos" : photos.notice}
              </p>
            ) : null}
          </>
        )}

        <div className="flex flex-col gap-1.5">
          <span aria-hidden className="text-sm font-medium">
            Title (optional)
          </span>
          <input
            id="field-title"
            name="title"
            aria-label="Title, optional"
            aria-invalid={shown.title ? true : undefined}
            placeholder="Add a title"
            autoComplete="off"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="w-full rounded-control border border-border bg-card px-3 text-base text-foreground placeholder:text-muted focus-visible:border-accent aria-[invalid=true]:border-danger h-12"
          />
          {shown.title ? (
            <p className="text-sm text-danger">{shown.title}</p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1">
          <span aria-hidden className="text-sm font-medium">
            Caption
          </span>
          <textarea
            id="field-story"
            name="story"
            aria-label="Caption"
            aria-invalid={shown.story ? true : undefined}
            rows={3}
            placeholder="Write a caption…"
            value={story}
            onChange={(event) => setStory(event.target.value)}
            className="w-full rounded-control border border-border bg-card px-3 text-base text-foreground placeholder:text-muted focus-visible:border-accent aria-[invalid=true]:border-danger min-h-28 resize-none py-2.5 leading-normal"
          />
          {shown.story ? (
            <p className="text-sm text-danger">{shown.story}</p>
          ) : null}
          {story.length > 0 ? (
            <p className="text-right text-xs text-muted">
              {Math.max(LIMITS.storyMax - story.length, 0)} characters left
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span aria-hidden className="text-sm font-medium">
              Date
            </span>
            <button
              type="button"
              onClick={() => setDateOpen(true)}
              aria-label={
                date
                  ? `Date: ${eventDate ? formatEventDate(eventDate) : "not set"}. Change`
                  : "Date, loading"
              }
              className="press inline-flex h-12 items-center gap-2 rounded-control border border-border bg-card px-3 text-left text-sm"
            >
              <CalendarIcon className="size-5 shrink-0 text-muted" />
              <span className="truncate">
                {date
                  ? eventDate
                    ? formatEventDate(eventDate)
                    : "Pick a date"
                  : "…"}
              </span>
            </button>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span aria-hidden className="text-sm font-medium">
              Place
            </span>
            <div className="relative">
              <PinIcon
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted"
              />
              <input
                id="field-place"
                name="place"
                aria-label="Place, optional"
                aria-invalid={shown.place ? true : undefined}
                placeholder="Where?"
                autoComplete="off"
                value={place}
                onChange={(event) => setPlace(event.target.value)}
                className="w-full rounded-control border border-border bg-card px-3 text-base text-foreground placeholder:text-muted focus-visible:border-accent aria-[invalid=true]:border-danger h-12 pl-10 text-sm"
              />
            </div>
          </div>
        </div>
        {shown.place ? (
          <p className="text-sm text-danger">{shown.place}</p>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <span aria-hidden className="text-sm font-medium">
            Who was there (Companions)
          </span>
          <span aria-hidden className="text-xs text-muted">
            {people.length + 1} / {LIMITS.companionsMax}
          </span>
        </div>
        <div className="-mt-2 flex flex-wrap items-center gap-2">
          {panel === "who"
            ? null
            : people.map((person) => (
                <span
                  key={person.id}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-raised py-1 pl-1 pr-1 text-sm"
                >
                  <Avatar
                    id={person.id}
                    displayName={person.displayName}
                    size={28}
                    labelled={false}
                  />
                  {person.displayName}
                  <button
                    type="button"
                    aria-label={`Remove ${person.displayName} from this Moment`}
                    onClick={() =>
                      setPeople(people.filter((p) => p.id !== person.id))
                    }
                    className="press inline-flex size-7 items-center justify-center rounded-full text-muted hover:text-foreground"
                  >
                    <CloseIcon className="size-4" />
                  </button>
                </span>
              ))}
          <button
            type="button"
            aria-label="Who was there"
            aria-expanded={panel === "who"}
            onClick={() => setPanel(panel === "who" ? null : "who")}
            className="press inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border px-3 text-sm font-medium text-accent hover:bg-accent-soft"
          >
            <PlusIcon className="size-4" />
            {people.length > 0 ? "Add more" : "Add"}
          </button>
        </div>
        {partial ? <p className="text-sm text-muted">{partial}</p> : null}
        {fields.date ? (
          <p className="text-sm text-danger">{fields.date}</p>
        ) : null}

        <div
          className={cn("flex-col gap-2", panel === "who" ? "flex" : "hidden")}
        >
          <PeoplePicker
            me={me}
            friends={friends}
            value={people}
            onChange={(next) => {
              setPeople(next);
              setBadIds([]);
            }}
            badIds={badIds}
          />
          {shown.companions ? (
            <p className="text-sm text-danger">{shown.companions}</p>
          ) : null}
        </div>

        <p className="flex items-center gap-2 text-sm text-muted">
          <LockIcon className="size-4 shrink-0" />
          Only the people you tag can see this
        </p>
      </fieldset>

      {/* AC-10: sticks to the bottom at every width, so Share is always in reach. */}
      <div className="sticky bottom-[var(--kb-inset,0px)] z-20 mt-auto -mx-4 flex flex-col items-stretch gap-2 bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:-mx-6 md:px-6">
        {waiting ? (
          <p role="status" className="min-w-0 flex-1 text-sm text-muted">
            {waiting}
          </p>
        ) : null}
        <Button
          type="submit"
          busy={sharing}
          disabled={waiting !== null}
          className="w-full min-h-[52px] rounded-full text-base font-semibold"
        >
          {sharing ? null : <SendIcon className="size-5" />}
          {sharing ? "Sharing…" : "Share Moment"}
        </Button>
      </div>

      <Dialog
        open={dateOpen}
        onClose={() => setDateOpen(false)}
        title="When was it?"
      >
        {date ? (
          <MomentDateField
            label="Date"
            value={date}
            onChange={setDate}
            error={fields.date}
          />
        ) : null}
        <p className="text-sm text-muted">
          Not sure of the exact day? Choose just a year or a month.
        </p>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={() => setDate(todayParts())}>
            Today
          </Button>
          <Button onClick={() => setDateOpen(false)}>Done</Button>
        </div>
      </Dialog>

      <Dialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="Leave without sharing?"
      >
        <p className="text-muted">What you added will be lost.</p>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={() => setConfirmCancel(false)}>
            Keep editing
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setConfirmCancel(false);
              router.push("/");
            }}
          >
            Leave
          </Button>
        </div>
      </Dialog>
    </form>
  );
}
