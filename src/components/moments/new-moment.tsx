"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  createMomentAction,
  updateMomentAction,
  type CreateResult,
} from "@/app/actions/moments";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { HideChrome } from "@/components/shell/hide-chrome";
import { useSheet } from "@/components/shell/sheet";
import { Avatar } from "@/components/ui/avatar";
import {
  CalendarIcon,
  CameraIcon,
  ChevronRightIcon,
  ImageIcon,
  LockIcon,
  PinIcon,
  UsersIcon,
} from "@/components/ui/icons";
import { MomentDateField } from "@/components/ui/moment-date-field";
import { cn } from "@/lib/cn";
import { LIMITS } from "@/lib/data/rules";
import {
  formatEventDate,
  precisionNote,
  toDateParts,
  toEventDate,
  type DateParts,
} from "@/lib/event-date";
import { MESSAGES } from "@/lib/messages";
import type { InviteOutcome } from "@/lib/data/invite-mail";
import { InviteResults } from "./invite-results";
import { PeoplePicker, type Chosen, type PickerFriend } from "./people-picker";
import { PhotoArea, splitPhotos, useFileDrop } from "./photo-area";
import { usePhotoUploads, type PhotoTile } from "./use-photo-uploads";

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

export type EditableMomentData = {
  title: string;
  story?: string;
  eventDate: string;
  place?: string;
  people: Chosen[];
  photos: PhotoTile[];
  pendingInviteCount?: number;
};

export function NewMoment({
  momentId: initialId,
  token: initialToken,
  me,
  friends,
  initial,
}: {
  momentId: string;
  token: string;
  me: { id: string; displayName: string };
  friends: PickerFriend[];
  initial?: EditableMomentData;
}) {
  const editing = Boolean(initial);
  const router = useRouter();
  // Opened from inside the app, the composer is a sheet over the page you were on (design test).
  const sheet = useSheet();
  // The page can re-render with a new id (the Circle actions refresh the tree). This Moment keeps
  // the id and token it started with, so photos already uploaded stay attached to it.
  const [{ momentId, token }] = useState({
    momentId: initialId,
    token: initialToken,
  });
  const [selectedUid, setSelectedUid] = useState<string | null>(
    initial?.photos[0]?.uid ?? null,
  );
  const [title, setTitle] = useState(initial?.title ?? "");
  const [story, setStory] = useState(initial?.story ?? "");
  const [place, setPlace] = useState(initial?.place ?? "");
  const [people, setPeople] = useState<Chosen[]>(initial?.people ?? []);
  // Spec 0020: addresses to invite when the Moment is shared, and the results to show if any could not be sent.
  const [invitees, setInvitees] = useState<string[]>([]);
  const [inviteResults, setInviteResults] = useState<{
    path: string;
    results: InviteOutcome[];
  } | null>(null);
  const [badIds, setBadIds] = useState<string[]>([]);
  const initialDate = initial ? toDateParts(initial.eventDate) : null;
  // Read from the device clock after the page mounts (spec 0006 AC-6). Until then the row is a placeholder in new mode.
  const [date, setDate] = useState<DateParts | null>(initialDate);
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
  const cameraInput = useRef<HTMLInputElement>(null);
  const banner = useRef<HTMLDivElement>(null);
  const photos = usePhotoUploads({
    momentId,
    token,
    initialTiles: initial?.photos,
  });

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
    setStartDate(today);
    if (!initial) setDate(today);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only read today once on mount
  }, []);

  const dirty = initial
    ? title !== initial.title ||
      story !== (initial.story ?? "") ||
      place !== (initial.place ?? "") ||
      (date !== null && initialDate !== null && !sameDate(date, initialDate)) ||
      invitees.length > 0 ||
      people.length !== initial.people.length ||
      people.some((p, i) => p.id !== initial.people[i]?.id) ||
      photos.tiles.length !== initial.photos.length ||
      photos.tiles.some((t, i) => t.uid !== initial.photos[i]?.uid)
    : photos.tiles.length > 0 ||
      title !== "" ||
      story !== "" ||
      place !== "" ||
      people.length > 0 ||
      invitees.length > 0 ||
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

  // The reason Share/Save cannot be pressed yet, in words (AC-9), in this order.
  const verb = editing ? "save" : "share";
  const waiting = !hasContent
    ? editing
      ? "Add a photo, a title or a caption to save."
      : MESSAGES.momentEmpty
    : Object.keys(errors).length > 0
      ? `Fix the fields above to ${verb}.`
      : date === null
        ? "Share is waiting for today's date."
        : eventDate === null
          ? `Enter a year from 1850 to 2100 to ${verb}.`
          : photos.failed > 0
            ? `${editing ? "Save" : "Share"} is waiting: retry or remove the photo that failed.`
            : photos.pending > 0
              ? `${editing ? "Save" : "Share"} is waiting for your photos to finish.`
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
      const payload = {
        id: momentId,
        token,
        title,
        year: date.year,
        month: date.month,
        day: date.day,
        story,
        place,
        companionIds: people.map((p) => p.id),
        inviteEmails: invitees,
        keepsakes: photos.tiles.map((t) => ({
          key: t.key!,
          thumbKey: t.thumbKey!,
          width: t.width!,
          height: t.height!,
          bytes: t.bytes!,
        })),
      };
      try {
        result = editing
          ? await updateMomentAction(payload)
          : await createMomentAction(payload);
      } catch (error) {
        // A successful share/save ends in redirect(), which surfaces here as a NEXT_REDIRECT error whose
        // digest holds the address. That is success, so follow it and show nothing.
        const digest = (error as { digest?: unknown })?.digest;
        if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT;")) {
          const target = digest.split(";")[2];
          sending.current = false;
          setStatus("shared");
          if (target?.startsWith("/")) {
            // In the sheet: slide it away, then swap /new in history for the Hearth, so Back skips the composer.
            if (sheet) sheet.close(() => router.replace(target));
            else if (editing) router.replace(target);
            else router.push(target, { transitionTypes: ["sheet-down"] });
          }
          return;
        }
        // Next throws this when the reply was an HTML page, which means the session ended (spec 0006 AC-18).
        const html =
          error instanceof Error && /unexpected response/i.test(error.message);
        if (html) result = { status: "signed_out" };
        else {
          // Type and message only: never the token, links or what the person typed.
          console.error(
            editing ? "update failed" : "share failed",
            error instanceof Error
              ? `${error.name}: ${error.message}`
              : "unknown",
          );
          setMessage(
            editing
              ? "Could not save. Check your connection and try again."
              : "Could not share. Check your connection and try again.",
          );
          failed = true;
        }
      }
      // A success redirects (or, with invitees, returns `shared`), so only failures come back here.
      sending.current = false;
      if (result?.status === "shared") {
        // Spec 0020 AC-12: the Moment is saved. Go on at once when every invite was sent; otherwise show which were not.
        setStatus("shared");
        if (result.inviteResults.every((r) => r.status === "sent"))
          goAfterShare(result.path);
        else
          setInviteResults({
            path: result.path,
            results: result.inviteResults,
          });
        return;
      }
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

  /** Away from the composer after a share/save: slide the sheet down, or go to the target. */
  function goAfterShare(target: string) {
    if (!target.startsWith("/")) return;
    // In the sheet: slide it away, then swap /new in history for the Album, so Back skips the composer.
    if (sheet) sheet.close(() => router.replace(target));
    else if (editing) router.replace(target);
    else router.push(target, { transitionTypes: ["sheet-down"] });
  }

  function exitTarget() {
    if (sheet) sheet.close();
    else if (editing)
      router.push(`/moments/${momentId}`, { transitionTypes: ["nav-back"] });
    else router.push("/", { transitionTypes: ["sheet-down"] });
  }

  function leave() {
    if (dirty) setConfirmCancel(true);
    else exitTarget();
  }

  const partial = precisionNote(eventDate);
  const yesterday = startDate ? shiftDay(startDate, -1) : null;
  const whichDay =
    date && startDate
      ? sameDate(date, startDate)
        ? "today"
        : yesterday && sameDate(date, yesterday)
          ? "yesterday"
          : "other"
      : null;
  const names = people.map((p) => p.displayName);
  const audience = names.length
    ? `Shared with ${joinNames(names)}`
    : "Only you will see this until you add people";

  if (inviteResults) {
    return (
      <InviteResults
        results={inviteResults.results}
        onDone={() => goAfterShare(inviteResults.path)}
      />
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        share();
      }}
      className={cn(
        "flex flex-col",
        sheet
          ? "flex-1"
          : "max-md:min-h-[calc(100dvh-max(0.5rem,env(safe-area-inset-top)))]",
      )}
    >
      {/* Spec 0014 AC-10: on phones the Share bar replaces the tab bar on this screen. */}
      {sheet ? null : <HideChrome />}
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
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        aria-label="Take a photo"
        onChange={(event) => {
          photos.add([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />

      {/* Design test (album look): a sheet header, Cancel on the left and the name in the middle. */}
      <header className="-mx-2 grid grid-cols-3 items-center">
        <button
          type="button"
          onClick={leave}
          disabled={sharing}
          className="press min-h-11 justify-self-start px-2 text-sm disabled:opacity-50"
        >
          Cancel
        </button>
        <h1 className="justify-self-center text-sm font-semibold">
          {editing ? "Edit Moment" : "New Moment"}
        </h1>
        <span />
      </header>

      {signedOut || message ? (
        <div
          ref={banner}
          tabIndex={-1}
          className="mt-2 scroll-mt-24 outline-none"
        >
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
              You were signed out. Sign in in a new tab, then press{" "}
              {editing ? "Save changes" : "Share"} again. Nothing you typed is
              lost.
            </Banner>
          ) : (
            <Banner tone="danger">{message}</Banner>
          )}
        </div>
      ) : null}

      <fieldset
        disabled={sharing}
        className="mx-auto mt-2 flex w-full min-w-0 max-w-xl flex-col"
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
          // Photo first: an empty square the size of the finished post, with the two ways to add photos.
          <div
            className={cn(
              "flex aspect-square w-full flex-col items-center justify-center gap-3.5 rounded-photo bg-card ring-1",
              dragging ? "ring-accent" : "ring-border",
            )}
          >
            <ImageIcon className="size-8 text-muted" />
            <p role="status" className="text-sm text-muted">
              {dragging
                ? "Drop to add photos"
                : (photos.notice ?? "Start with a photo")}
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => cameraInput.current?.click()}
                className="press inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-meta font-medium hover:bg-raised"
              >
                <CameraIcon className="size-4" />
                Camera
              </button>
              <button
                type="button"
                aria-label="Add photos"
                onClick={() => fileInput.current?.click()}
                className="press inline-flex h-9 items-center rounded-full bg-foreground px-4 text-meta font-semibold text-background"
              >
                Choose photos
              </button>
            </div>
            <button
              type="button"
              onClick={() => document.getElementById("field-title")?.focus()}
              className="min-h-8 px-2 text-xs text-muted hover:text-foreground"
            >
              or write without a photo
            </button>
          </div>
        )}

        {/* The title and caption are typed straight onto the page: no boxes, set like the post they make. */}
        <input
          id="field-title"
          name="title"
          aria-label="Title, optional"
          aria-invalid={shown.title ? true : undefined}
          placeholder="Give it a title"
          autoComplete="off"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="mt-5 w-full border-0 bg-transparent p-0 font-serif text-title font-semibold tracking-tight text-foreground outline-none placeholder:text-muted/70"
        />
        {shown.title ? (
          <p className="text-sm text-danger">{shown.title}</p>
        ) : null}
        <textarea
          id="field-story"
          name="story"
          aria-label="Caption"
          aria-invalid={shown.story ? true : undefined}
          rows={2}
          placeholder="What happened?"
          value={story}
          onChange={(event) => setStory(event.target.value)}
          className="mt-1.5 w-full resize-none border-0 bg-transparent p-0 font-serif text-lead italic leading-relaxed text-foreground/85 outline-none placeholder:text-muted/70"
        />
        {shown.story ? (
          <p className="text-sm text-danger">{shown.story}</p>
        ) : null}
        {story.length > LIMITS.storyMax - 100 ? (
          <p className="text-right text-xs text-muted">
            {Math.max(LIMITS.storyMax - story.length, 0)} characters left
          </p>
        ) : null}

        <div className="mt-3 flex flex-col border-t border-border">
          <div className="flex min-h-12 items-center gap-3 border-b border-border py-1.5">
            <CalendarIcon className="size-4 shrink-0 text-muted" />
            <div
              role="group"
              aria-label="When was it?"
              className="flex flex-wrap gap-1.5"
            >
              <button
                type="button"
                aria-pressed={whichDay === "today"}
                disabled={!startDate}
                onClick={() => startDate && setDate(startDate)}
                className={chip(whichDay === "today")}
              >
                Today
              </button>
              <button
                type="button"
                aria-pressed={whichDay === "yesterday"}
                disabled={!yesterday}
                onClick={() => yesterday && setDate(yesterday)}
                className={chip(whichDay === "yesterday")}
              >
                Yesterday
              </button>
              <button
                type="button"
                aria-pressed={whichDay === "other"}
                onClick={() => setDateOpen(true)}
                aria-label={
                  whichDay === "other" && eventDate
                    ? `Date: ${formatEventDate(eventDate)}. Change`
                    : "Pick a date"
                }
                className={chip(whichDay === "other")}
              >
                {whichDay === "other"
                  ? eventDate
                    ? formatEventDate(eventDate)
                    : "Pick a date"
                  : "Pick a date"}
              </button>
            </div>
          </div>
          {partial ? (
            <p className="pt-1 text-xs text-muted">{partial}</p>
          ) : null}
          {fields.date ? (
            <p className="text-sm text-danger">{fields.date}</p>
          ) : null}

          <label className="flex min-h-12 items-center gap-3 border-b border-border">
            <PinIcon aria-hidden className="size-4 shrink-0 text-muted" />
            <input
              id="field-place"
              name="place"
              aria-label="Place, optional"
              aria-invalid={shown.place ? true : undefined}
              placeholder="Add a place"
              autoComplete="off"
              value={place}
              onChange={(event) => setPlace(event.target.value)}
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-meta text-foreground outline-none placeholder:text-muted"
            />
          </label>
          {shown.place ? (
            <p className="text-sm text-danger">{shown.place}</p>
          ) : null}

          <button
            type="button"
            aria-label="Who was there"
            aria-expanded={panel === "who"}
            onClick={() => setPanel("who")}
            className="press flex min-h-12 items-center gap-3 border-b border-border text-left text-meta"
          >
            {people.length > 0 ? (
              <span aria-hidden className="flex shrink-0 pr-1.5">
                {people.slice(0, 3).map((person) => (
                  <span
                    key={person.id}
                    className="-mr-1.5 inline-flex rounded-full ring-2 ring-background"
                  >
                    <Avatar
                      id={person.id}
                      displayName={person.displayName}
                      size={20}
                      labelled={false}
                    />
                  </span>
                ))}
              </span>
            ) : (
              <UsersIcon className="size-4 shrink-0 text-muted" />
            )}
            <span
              className={cn(
                "min-w-0 flex-1 truncate",
                people.length ? "text-foreground" : "text-muted",
              )}
            >
              {people.length ? `With ${joinNames(names)}` : "Who was there?"}
            </span>
            <span className="text-xs text-muted">
              {people.length ? "Edit" : ""}
            </span>
            {people.length ? null : (
              <ChevronRightIcon className="size-4 text-muted" />
            )}
          </button>
          {shown.companions ? (
            <p className="text-sm text-danger">{shown.companions}</p>
          ) : null}
        </div>
      </fieldset>

      {/* AC-10: sticks to the bottom at every width, so Share is always in reach. */}
      <div className="sticky bottom-[var(--kb-inset,0px)] z-20 mt-auto -mx-4 flex flex-col items-stretch gap-2 border-t border-border bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:-mx-6 md:mt-6 md:px-6">
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <LockIcon className="size-3.5 shrink-0" />
          {audience}
        </p>
        {waiting && hasContent ? (
          <p role="status" className="text-xs text-muted">
            {waiting}
          </p>
        ) : null}
        <Button
          type="submit"
          busy={sharing}
          disabled={waiting !== null}
          className="min-h-12 w-full rounded-full text-sm font-semibold"
        >
          {sharing
            ? editing
              ? "Saving…"
              : "Sharing…"
            : editing
              ? "Save changes"
              : "Share Moment"}
        </Button>
      </div>

      <Dialog
        open={panel === "who"}
        onClose={() => setPanel(null)}
        title="Who was there?"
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
          invitees={invitees}
          onInviteesChange={setInvitees}
          reservedSlots={initial?.pendingInviteCount ?? 0}
        />
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <LockIcon className="size-3.5 shrink-0" />
          Only the people you choose can see this Moment
        </p>
        <div className="flex justify-end">
          <Button onClick={() => setPanel(null)}>Done</Button>
        </div>
      </Dialog>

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
        title={editing ? "Discard changes?" : "Leave without sharing?"}
      >
        <p className="text-muted">
          {editing
            ? "Changes you made will not be saved."
            : "What you added will be lost."}
        </p>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={() => setConfirmCancel(false)}>
            Keep editing
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setConfirmCancel(false);
              exitTarget();
            }}
          >
            {editing ? "Discard" : "Leave"}
          </Button>
        </div>
      </Dialog>
    </form>
  );
}

/** A quick pick in the date row. The chosen one is filled, the others outlined. */
function chip(on: boolean) {
  return cn(
    "press inline-flex h-7 items-center rounded-full px-3 text-xs disabled:opacity-50",
    on
      ? "bg-foreground font-semibold text-background"
      : "border border-border text-foreground hover:bg-raised",
  );
}

/** The day before (or after) a full date, in the person's own calendar. */
function shiftDay(parts: DateParts, by: number): DateParts {
  const d = new Date(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day) + by,
  );
  return {
    year: String(d.getFullYear()),
    month: String(d.getMonth() + 1),
    day: String(d.getDate()),
  };
}

/** "Priya", "Priya and Anaya", "Priya, Rohan and Anaya". */
function joinNames(list: string[]): string {
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}
