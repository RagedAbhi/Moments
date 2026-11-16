"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createMomentAction, type CreateResult } from "@/app/actions/moments";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SOFT_CONTROL } from "@/components/ui/field";
import { ClockIcon, ImageIcon, PinIcon, UsersIcon } from "@/components/ui/icons";
import { MomentDateField } from "@/components/ui/moment-date-field";
import { cn } from "@/lib/cn";
import { LIMITS } from "@/lib/data/rules";
import { formatEventDate, precisionNote, toEventDate, type DateParts } from "@/lib/event-date";
import { MESSAGES } from "@/lib/messages";
import { PeoplePicker, type Chosen, type PickerFriend } from "./people-picker";
import { PhotoArea, splitPhotos, useFileDrop } from "./photo-area";
import { usePhotoUploads } from "./use-photo-uploads";

// New Moment as one screen (spec 0014, replacing the two steps of spec 0006): the photo area on the left, the
// title, caption, who was there, place and date on the right, and Share in a bar that sticks to the bottom.

type Status = "idle" | "sharing" | "shared";

const sameDate = (a: DateParts, b: DateParts) => a.year === b.year && a.month === b.month && a.day === b.day;

/** The person's own day, read from the device clock. Never called during the server render. */
function todayParts(): DateParts {
  const now = new Date();
  return { year: String(now.getFullYear()), month: String(now.getMonth() + 1), day: String(now.getDate()) };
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
  const [{ momentId, token }] = useState({ momentId: initialId, token: initialToken });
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
  const [panel, setPanel] = useState<"who" | "place" | null>(null);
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
  const dragging = useFileDrop((files) => {
    const { photos: picked, rejected } = splitPhotos(files);
    photos.add(picked, { rejected });
  }, sharing || dateOpen || confirmCancel);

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
  if (title.trim().length > LIMITS.titleMax) errors.title = `Use ${LIMITS.titleMax} characters or fewer.`;
  if (story.length > LIMITS.storyMax) errors.story = `Use ${LIMITS.storyMax} characters or fewer.`;
  if (place.trim().length > LIMITS.placeMax) errors.place = `Use ${LIMITS.placeMax} characters or fewer.`;
  const shown = { ...fields, ...errors };
  const eventDate = date ? toEventDate(date) : null;

  // AC-2: at least a photo, a title or a caption.
  const hasContent = photos.tiles.length > 0 || title.trim() !== "" || story.trim() !== "";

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
    if (sending.current || status === "sharing" || waiting !== null || eventDate === null || !date) return;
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
        const html = error instanceof Error && /unexpected response/i.test(error.message);
        if (html) result = { status: "signed_out" };
        else {
          // Type and message only: never the token, links or what the person typed.
          console.error("share failed", error instanceof Error ? `${error.name}: ${error.message}` : "unknown");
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
        const fieldRefusal = result.fields && Object.keys(result.fields).length > 0 && result.message === MESSAGES.momentInvalid;
        setMessage(fieldRefusal ? null : result.message);
        setFields(result.fields ?? {});
        setBadIds(result.badPeople ?? []);
        if (result.photoIndex !== undefined && result.message.startsWith("Photo ")) {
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
      className="flex flex-col gap-6"
    >
      {/* Spec 0014 AC-10: on phones the Share bar replaces the tab bar on this screen. */}
      <span data-hide-tab-bar hidden />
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

      <div className="flex items-center justify-between gap-3">
        <h1 className="font-serif text-h1 font-medium">New Moment</h1>
        <Button variant="quiet" onClick={leave} disabled={sharing}>
          Cancel
        </Button>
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
              You were signed out. Sign in in a new tab, then press Share again. Nothing you typed is lost.
            </Banner>
          ) : (
            <Banner tone="danger">{message}</Banner>
          )}
        </div>
      ) : null}

      <fieldset disabled={sharing} className="mx-auto flex w-full min-w-0 max-w-xl flex-col gap-4">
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
        ) : dragging || photos.notice ? (
          <p role="status" className={cn("text-sm", dragging ? "font-medium text-foreground" : "text-muted")}>
            {dragging ? "Drop to add photos" : photos.notice}
          </p>
        ) : null}

        <div className="flex items-center gap-2 border-b border-border-strong">
          <input
            id="field-title"
            name="title"
            aria-label="Title, optional"
            aria-invalid={shown.title ? true : undefined}
            placeholder="Add a title"
            autoComplete="off"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="h-12 min-w-0 flex-1 bg-transparent font-serif text-xl text-foreground placeholder:text-muted focus-visible:outline-none"
          />
          <Button
            variant="ghost"
            iconOnly
            aria-label={photos.tiles.length > 0 ? "Add more photos" : "Add photos"}
            disabled={photos.tiles.length >= LIMITS.momentKeepsakesMax}
            onClick={() => fileInput.current?.click()}
          >
            <ImageIcon className="size-6" />
          </Button>
        </div>
        {shown.title ? <p className="-mt-2 text-sm text-danger">{shown.title}</p> : null}

        <div className="flex flex-col gap-1">
          <textarea
            id="field-story"
            name="story"
            aria-label="Caption"
            aria-invalid={shown.story ? true : undefined}
            rows={3}
            placeholder="Write a caption…"
            value={story}
            onChange={(event) => setStory(event.target.value)}
            className="min-h-20 w-full resize-none rounded-lg bg-transparent py-2 text-base leading-normal text-foreground placeholder:text-muted focus-visible:outline-none"
          />
          {shown.story ? <p className="text-sm text-danger">{shown.story}</p> : null}
          {story.length > 0 ? (
            <p className="text-xs text-muted">{Math.max(LIMITS.storyMax - story.length, 0)} characters left</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: "who", Icon: UsersIcon, label: "Who was there", text: people.length > 0 ? `You + ${people.length}` : "" },
              { key: "place", Icon: PinIcon, label: "Add place", text: place.trim() },
            ] as const
          ).map(({ key, Icon, label, text }) => (
            <button
              key={key}
              type="button"
              aria-label={label}
              aria-expanded={panel === key}
              onClick={() => setPanel(panel === key ? null : key)}
              className={cn(
                "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm hover:bg-raised",
                panel === key || text ? "bg-raised text-foreground" : "text-muted",
              )}
            >
              <Icon className="size-5 shrink-0" />
              {text ? <span className="max-w-32 truncate">{text}</span> : null}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setDateOpen(true)}
            aria-label={date ? `Date: ${eventDate ? formatEventDate(eventDate) : "not set"}. Change` : "Date, loading"}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full bg-raised px-3 text-sm text-foreground"
          >
            <ClockIcon className="size-5 shrink-0" />
            <span className="max-w-40 truncate">{date ? (eventDate ? formatEventDate(eventDate) : "Pick a date") : "…"}</span>
          </button>
        </div>
        {partial ? <p className="text-sm text-muted">{partial}</p> : null}
        {fields.date ? <p className="text-sm text-danger">{fields.date}</p> : null}

        <div className={cn("flex-col gap-2", panel === "who" ? "flex" : "hidden")}>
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
          {shown.companions ? <p className="text-sm text-danger">{shown.companions}</p> : null}
        </div>

        <div className={cn("flex-col gap-1", panel === "place" ? "flex" : "hidden")}>
          <input
            id="field-place"
            name="place"
            aria-label="Place, optional"
            aria-invalid={shown.place ? true : undefined}
            placeholder="Where was this?"
            autoComplete="off"
            value={place}
            onChange={(event) => setPlace(event.target.value)}
            className={cn(SOFT_CONTROL, "h-11")}
          />
          {shown.place ? <p className="text-sm text-danger">{shown.place}</p> : null}
        </div>
      </fieldset>

      {/* AC-10: sticks to the bottom at every width, so Share is always in reach. */}
      <div className="sticky bottom-0 z-20 -mx-4 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-border bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:-mx-6 md:px-6">
        {waiting ? (
          <p role="status" className="min-w-0 flex-1 text-sm text-muted">
            {waiting}
          </p>
        ) : null}
        <Button type="submit" busy={sharing} disabled={waiting !== null}>
          {sharing ? "Sharing…" : "Share"}
        </Button>
      </div>

      <Dialog open={dateOpen} onClose={() => setDateOpen(false)} title="When was it?">
        {date ? <MomentDateField label="Date" value={date} onChange={setDate} error={fields.date} /> : null}
        <p className="text-sm text-muted">Not sure of the exact day? Choose just a year or a month.</p>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="quiet" onClick={() => setDate(todayParts())}>
            Today
          </Button>
          <Button onClick={() => setDateOpen(false)}>Done</Button>
        </div>
      </Dialog>

      <Dialog open={confirmCancel} onClose={() => setConfirmCancel(false)} title="Leave without sharing?">
        <p className="text-muted">What you added will be lost.</p>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="quiet" onClick={() => setConfirmCancel(false)}>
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
