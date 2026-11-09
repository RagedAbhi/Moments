"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createMomentAction, type CreateResult } from "@/app/actions/moments";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, TextArea } from "@/components/ui/field";
import { ImageIcon } from "@/components/ui/icons";
import { MomentDateField } from "@/components/ui/moment-date-field";
import { LIMITS } from "@/lib/data/rules";
import { formatEventDate, toEventDate, type DateParts } from "@/lib/event-date";
import { PeoplePicker, type Chosen, type PickerFriend } from "./people-picker";
import { PhotoTiles } from "./photo-tiles";
import { usePhotoUploads } from "./use-photo-uploads";

// New Moment (spec 0006): step 1 picks photos (or skips them), step 2 is one screen with a preview,
// a title, a caption and three rows for who was there, the place and the date.

type Step = "pick" | "compose";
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
  const [step, setStep] = useState<Step>("pick");
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [story, setStory] = useState("");
  const [place, setPlace] = useState("");
  const [people, setPeople] = useState<Chosen[]>([]);
  const [badIds, setBadIds] = useState<string[]>([]);
  // Read from the device clock after the page mounts (AC-6). Until then the row is a placeholder.
  const [date, setDate] = useState<DateParts | null>(null);
  const [startDate, setStartDate] = useState<DateParts | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [, startTransition] = useTransition();
  const sending = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const photos = usePhotoUploads({ momentId, token });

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

  // AC-19: closing the tab or reloading asks first. A successful share does not.
  useEffect(() => {
    if (!dirty || status === "shared") return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty, status]);

  // AC-4, AC-5: nothing is cut silently. Over the limit shows a message and blocks Share.
  const errors: Record<string, string> = {};
  if (title.trim().length > LIMITS.titleMax) errors.title = `Use ${LIMITS.titleMax} characters or fewer.`;
  if (story.length > LIMITS.storyMax) errors.story = `Use ${LIMITS.storyMax} characters or fewer.`;
  if (place.trim().length > LIMITS.placeMax) errors.place = `Use ${LIMITS.placeMax} characters or fewer.`;
  const shown = { ...fields, ...errors };
  const eventDate = date ? toEventDate(date) : null;

  // The reason Share cannot be pressed yet, in words (AC-4, AC-6, AC-15).
  const waiting =
    title.trim() === ""
      ? "Add a title to share."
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

  function pick(files: File[]) {
    if (files.length === 0) return;
    photos.add(files);
    setStep("compose");
  }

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
        // Next throws this when the reply was an HTML page, which means the session ended (AC-18).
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
        setMessage(result.message);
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

  const sharing = status === "sharing";
  const hiddenInput = (
    <input
      ref={fileInput}
      type="file"
      accept="image/*"
      multiple
      hidden
      aria-label="Choose photos"
      onChange={(event) => {
        pick([...(event.target.files ?? [])]);
        // Choosing the same file again must still fire a change.
        event.target.value = "";
      }}
    />
  );

  if (step === "pick") {
    return (
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        {hiddenInput}
        <p className="max-w-sm text-muted">Start with photos, or write a Moment without any.</p>
        <Button className="min-h-14 w-full max-w-sm text-lg" onClick={() => fileInput.current?.click()}>
          <ImageIcon className="size-6" />
          Add photos
        </Button>
        <Button variant="ghost" onClick={() => setStep("compose")}>
          Write without photos
        </Button>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        share();
      }}
      className="flex flex-col gap-6"
    >
      {hiddenInput}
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
      ) : message ? (
        <Banner tone="danger">{message}</Banner>
      ) : null}

      <div className="grid gap-6 md:grid-cols-2 md:items-start">
        {photos.tiles.length > 0 ? (
          <PhotoTiles
            tiles={photos.tiles}
            selectedUid={selectedUid}
            notice={photos.notice}
            onSelect={setSelectedUid}
            onAddMore={() => fileInput.current?.click()}
            onRetry={photos.retry}
            onRemove={photos.remove}
            onReorder={photos.reorder}
          />
        ) : (
          <div className="flex flex-col items-start gap-2">
            <Button variant="quiet" onClick={() => fileInput.current?.click()}>
              <ImageIcon className="size-5" />
              Add photos
            </Button>
            {photos.notice ? (
              <p role="status" className="text-sm text-muted">
                {photos.notice}
              </p>
            ) : null}
          </div>
        )}

        <div className="flex flex-col gap-5">
          <Field
            label="Title"
            name="title"
            required
            autoComplete="off"
            value={title}
            error={shown.title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <TextArea
            label="Caption"
            name="story"
            rows={5}
            value={story}
            error={shown.story}
            hint={`${Math.max(LIMITS.storyMax - story.length, 0)} characters left`}
            onChange={(event) => setStory(event.target.value)}
          />

          <section aria-labelledby="who-row" className="flex flex-col gap-2">
            <h2 id="who-row" className="text-sm font-medium">
              Who was there
            </h2>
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
          </section>

          <Field
            label="Place, optional"
            name="place"
            autoComplete="off"
            value={place}
            error={shown.place}
            onChange={(event) => setPlace(event.target.value)}
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Date</span>
            <Button
              variant="quiet"
              className="justify-between"
              onClick={() => setDateOpen(true)}
              aria-label={date ? `Date: ${eventDate ? formatEventDate(eventDate) : "not set"}. Change` : "Date, loading"}
            >
              <span>{date ? (eventDate ? formatEventDate(eventDate) : "Pick a date") : "Checking today…"}</span>
              <span className="text-sm font-normal text-muted">Change</span>
            </Button>
            {fields.date ? <p className="text-sm text-danger">{fields.date}</p> : null}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {waiting ? (
          <p role="status" className="text-right text-sm text-muted">
            {waiting}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="quiet" onClick={leave} disabled={sharing}>
            Cancel
          </Button>
          <Button type="submit" busy={sharing} disabled={waiting !== null}>
            {sharing ? "Sharing…" : "Share"}
          </Button>
        </div>
      </div>

      <Dialog open={dateOpen} onClose={() => setDateOpen(false)} title="When was it?">
        {date ? <MomentDateField label="Date" value={date} onChange={setDate} error={fields.date} /> : null}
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
