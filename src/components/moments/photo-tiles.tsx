"use client";

import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, horizontalListSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { Button } from "@/components/ui/button";
import { AlertIcon, CheckCircleIcon, ImageIcon, SpinnerIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { LIMITS } from "@/lib/data/rules";
import type { PhotoTile } from "./use-photo-uploads";

// The photos of New Moment step 2 (spec 0006 AC-3): a large preview of the selected photo and a
// strip of small ones. Every status is said in words, not by color alone.

export function statusText(tile: PhotoTile): string {
  switch (tile.status) {
    case "preparing":
      return "Preparing";
    case "uploading":
      return `Uploading ${Math.round(tile.percent)}%`;
    case "ready":
      return "Ready";
    case "failed":
      return `Failed: ${tile.error ?? "Upload failed."}`;
  }
}

/** A short form for under a small photo. The full words are in the preview's status line. */
function shortStatus(tile: PhotoTile): string {
  return tile.status === "failed" ? "Failed" : tile.status === "uploading" ? `${Math.round(tile.percent)}%` : statusText(tile);
}

function StatusIcon({ status }: { status: PhotoTile["status"] }) {
  if (status === "ready") return <CheckCircleIcon className="mt-0.5 size-4 shrink-0 text-success" />;
  if (status === "failed") return <AlertIcon className="mt-0.5 size-4 shrink-0 text-danger" />;
  return <SpinnerIcon className="mt-0.5 size-4 shrink-0 text-muted" />;
}

function SortableThumb({
  tile,
  number,
  selected,
  canMove,
  disabled,
  onSelect,
}: {
  tile: PhotoTile;
  number: number;
  selected: boolean;
  canMove: boolean;
  disabled: boolean;
  onSelect: (uid: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: tile.uid, disabled: !canMove || disabled });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)` : undefined, transition }}
      className={cn("relative w-20 shrink-0 motion-reduce:transition-none!", isDragging && "z-10 opacity-90 shadow-elevation-2")}
    >
      <button
        type="button"
        disabled={disabled}
        {...attributes}
        {...listeners}
        onClick={() => onSelect(tile.uid)}
        aria-label={`Photo ${number}, ${shortStatus(tile)}`}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "block aspect-square min-h-11 w-full overflow-hidden rounded-md bg-border outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent",
          canMove && "cursor-grab active:cursor-grabbing",
          selected ? "ring-2 ring-accent ring-offset-2 ring-offset-background" : "opacity-80",
        )}
      >
        {tile.stripUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local blob preview
          <img src={tile.stripUrl} alt="" draggable={false} className="size-full object-cover" />
        ) : null}
      </button>
      <p className="mt-0.5 text-center text-xs text-muted">{shortStatus(tile)}</p>
    </li>
  );
}

export function PhotoTiles({
  tiles,
  selectedUid,
  notice,
  onSelect,
  onAddMore,
  onRetry,
  onRemove,
  onReorder,
  disabled = false,
}: {
  disabled?: boolean;
  tiles: PhotoTile[];
  selectedUid: string | null;
  notice: string | null;
  onSelect: (uid: string) => void;
  onAddMore: () => void;
  onRetry: (uid: string) => void;
  onRemove: (uid: string) => void;
  onReorder: (uid: string, to: number) => void;
}) {
  const full = tiles.length >= LIMITS.momentKeepsakesMax;
  const index = Math.max(
    0,
    tiles.findIndex((t) => t.uid === selectedUid),
  );
  const selected: PhotoTile | undefined = tiles[index];
  const label = `photo ${index + 1}`;

  // AC-25: a mouse drag starts after a few pixels, a touch drag after a short hold (so a swipe still
  // scrolls the strip), and a keyboard drag starts on Space only (Enter keeps selecting).
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
    }),
  );
  const position = (id: string | number) => tiles.findIndex((t) => t.uid === id) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up photo ${position(active.id)} of ${tiles.length}.`,
    // Over its own place says nothing, so "Picked up" is not replaced straight away.
    onDragOver: ({ active, over }) =>
      over && over.id !== active.id ? `Photo ${position(active.id)} is now position ${position(over.id)} of ${tiles.length}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over ? `Dropped photo at position ${position(over.id)} of ${tiles.length}.` : `Dropped photo, it stays at position ${position(active.id)} of ${tiles.length}.`,
    onDragCancel: ({ active }) => `Move cancelled. Photo ${position(active.id)} is back at position ${position(active.id)} of ${tiles.length}.`,
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const to = tiles.findIndex((t) => t.uid === over.id);
    if (to >= 0) onReorder(String(active.id), to);
  };

  return (
    <div className="flex flex-col gap-3">
      {selected ? (
        <div className="flex flex-col gap-2">
          <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-lg bg-border">
            {selected.previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- a local blob preview
              <img src={selected.previewUrl} alt={`Preview of ${label}`} draggable={false} className="max-h-[60vh] w-full object-contain" />
            ) : (
              <p className="flex items-center gap-2 py-16 text-muted">
                <SpinnerIcon className="size-5" />
                Preparing
              </p>
            )}
          </div>
          <p role={selected.status === "failed" ? "alert" : "status"} className="flex items-start gap-1.5 text-sm">
            <StatusIcon status={selected.status} />
            <span>
              Photo {index + 1} of {tiles.length}: {statusText(selected)}
            </span>
          </p>
          {selected.status === "uploading" ? (
            <div
              role="progressbar"
              aria-label={`Upload progress for ${label}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(selected.percent)}
              className="h-2 overflow-hidden rounded-full bg-border"
            >
              <div className="h-full rounded-full bg-accent" style={{ width: `${selected.percent}%` }} />
            </div>
          ) : null}
        </div>
      ) : null}

      {tiles.length > 0 ? (
        <DndContext
          id="photo-strip"
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={onDragEnd}
          accessibility={{
            announcements,
            screenReaderInstructions: {
              draggable: "Press Space to move this photo. Then use the left and right arrow keys, Space to drop it, or Escape to cancel.",
            },
          }}
        >
          <SortableContext items={tiles.map((t) => t.uid)} strategy={horizontalListSortingStrategy}>
            <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Your photos">
              {tiles.map((tile, i) => (
                <SortableThumb
                  key={tile.uid}
                  tile={tile}
                  number={i + 1}
                  selected={tile.uid === selected?.uid}
                  canMove={tiles.length > 1}
                  disabled={disabled}
                  onSelect={onSelect}
                />
              ))}
              <li className="w-20 shrink-0">
                <button
                  type="button"
                  onClick={onAddMore}
                  disabled={full || disabled}
                  aria-label="Add photos"
                  className="flex aspect-square min-h-11 w-full flex-col items-center justify-center gap-1 rounded-md bg-raised text-sm text-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ImageIcon className="size-5" />
                  Add
                </button>
              </li>
            </ul>
          </SortableContext>
        </DndContext>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {selected ? (
          <>
            {selected.status === "failed" ? (
              <Button variant="secondary" disabled={disabled} onClick={() => onRetry(selected.uid)}>
                Retry
              </Button>
            ) : null}
            <Button variant="ghost" disabled={disabled} onClick={() => onRemove(selected.uid)} aria-label={`Remove ${label}`}>
              Remove
            </Button>
          </>
        ) : null}
        <span className="text-sm text-muted">
          {tiles.length} of {LIMITS.momentKeepsakesMax}
        </span>
      </div>
      {notice ? (
        <p role="status" className="text-sm text-muted">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
