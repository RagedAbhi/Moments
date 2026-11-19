"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ImageIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { PhotoTiles } from "./photo-tiles";
import type { PhotoTile } from "./use-photo-uploads";

// The photo side of the one screen composer (spec 0014 AC-5 to AC-7): a drop zone when empty, the
// preview and strip when there are photos, and one set of window level drop listeners so a file
// dropped anywhere on the page adds a photo and never makes the browser open it.

/** A dropped file is a photo when its type says so, or when it has no type but a HEIC or HEIF name. */
export function isPhotoFile(file: File): boolean {
  if (file.type !== "") return file.type.startsWith("image/");
  return /\.(heic|heif)$/i.test(file.name);
}

export function splitPhotos(files: File[]): { photos: File[]; rejected: number } {
  const photos = files.filter(isPhotoFile);
  return { photos, rejected: files.length - photos.length };
}

const carriesFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files");

/**
 * While mounted, cancels the browser's own handling of dropped files and hands them to `onFiles`.
 * Returns whether a file drag is over the window (for the highlight). `blocked` ignores the files (sharing,
 * or a dialog open) but still cancels the default so the page is never left.
 */
export function useFileDrop(onFiles: (files: File[]) => void, blocked: boolean): boolean {
  const [over, setOver] = useState(false);
  const handler = useRef(onFiles);
  const isBlocked = useRef(blocked);
  useEffect(() => {
    handler.current = onFiles;
    isBlocked.current = blocked;
  });

  useEffect(() => {
    let depth = 0;
    let own = false; // a drag that started inside the page (a photo already on it) is not a file drop
    const reset = () => {
      depth = 0;
      setOver(false);
    };
    const onDragStart = () => {
      own = true;
    };
    const onDragEnter = (event: DragEvent) => {
      if (own || !carriesFiles(event)) return;
      event.preventDefault();
      depth += 1;
      if (!isBlocked.current) setOver(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (own || !carriesFiles(event)) return;
      event.preventDefault();
    };
    const onDragLeave = (event: DragEvent) => {
      if (own || !carriesFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0 || event.relatedTarget === null) reset();
    };
    const onDrop = (event: DragEvent) => {
      if (own || !carriesFiles(event)) {
        own = false;
        return;
      }
      event.preventDefault();
      reset();
      if (isBlocked.current) return;
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length > 0) handler.current(files);
    };
    const onDragEnd = () => {
      own = false;
      reset();
    };
    window.addEventListener("dragstart", onDragStart);
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("dragend", onDragEnd);
    return () => {
      window.removeEventListener("dragstart", onDragStart);
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragend", onDragEnd);
    };
  }, []);

  return over;
}

export function PhotoArea({
  tiles,
  selectedUid,
  notice,
  dragging,
  disabled,
  onSelect,
  onAdd,
  onRetry,
  onRemove,
  onReorder,
}: {
  tiles: PhotoTile[];
  selectedUid: string | null;
  notice: string | null;
  /** A file is being dragged over the page. */
  dragging: boolean;
  disabled: boolean;
  onSelect: (uid: string) => void;
  /** Opens the file picker. */
  onAdd: () => void;
  onRetry: (uid: string) => void;
  onRemove: (uid: string) => void;
  onReorder: (uid: string, to: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {tiles.length === 0 ? (
        <div
          className={cn(
            "flex min-h-56 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-6 text-center",
            dragging ? "border-accent bg-raised" : "border-border-strong",
          )}
        >
          <ImageIcon className="size-8 text-muted" />
          <Button variant="secondary" onClick={onAdd} disabled={disabled}>
            Add photos
          </Button>
          <p className="text-sm text-muted">
            <span className="hidden [@media(hover:hover)]:inline">or drop photos here. </span>
            Photos are optional.
          </p>
        </div>
      ) : (
        <div className={cn("rounded-lg", dragging && "outline-2 outline-offset-4 outline-accent")}>
          <PhotoTiles
            tiles={tiles}
            selectedUid={selectedUid}
            notice={null}
            disabled={disabled}
            onSelect={onSelect}
            onAddMore={onAdd}
            onRetry={onRetry}
            onRemove={onRemove}
            onReorder={onReorder}
          />
        </div>
      )}
      <p role="status" className={cn("text-sm", dragging ? "font-medium text-foreground" : "text-muted")}>
        {dragging ? "Drop to add photos" : notice}
      </p>
    </div>
  );
}
