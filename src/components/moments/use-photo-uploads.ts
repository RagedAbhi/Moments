"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { LIMITS } from "@/lib/data/rules";
import {
  PrepareError,
  preparePhoto,
  PREPARE_MESSAGES,
} from "@/lib/photo-prepare";

// The photo list of New Moment (spec 0006 AC-2, AC-3, AC-13 to AC-15). Each photo moves
// preparing -> uploading -> ready, or to failed (and back to uploading on Retry).
// The browser only prepares one photo at a time (iOS tabs crash on several large decodes) and
// has at most 3 uploads in flight.

export type PhotoStatus = "preparing" | "uploading" | "ready" | "failed";

export type PhotoTile = {
  uid: string;
  name: string;
  status: PhotoStatus;
  percent: number;
  error?: string;
  /** The large picture (the prepared main file) and the small one for the strip, both local blob links. */
  previewUrl?: string;
  stripUrl?: string;
  width?: number;
  height?: number;
  bytes?: number;
  key?: string;
  thumbKey?: string;
};

export const NOT_PHOTOS_NOTICE = "Only photos can be added.";
export const PHOTO_LIMIT_NOTICE = `You can add up to ${LIMITS.momentKeepsakesMax} photos.`;

export const UPLOAD_MESSAGES = {
  signedOut: "Your session ended. Sign in again, then press Retry.",
  expired: "This form has expired. Copy your text and start a new Moment.",
  rejected: "This photo can't be uploaded. Remove it and try another.",
  tooMany: "Too many uploads just now. Wait a few minutes, then press Retry.",
  network: "Upload failed. Check your connection and press Retry.",
  refused:
    "Upload was refused. Press Retry. If it keeps happening, tell the person who runs Moments.",
} as const;

type Action =
  | { type: "add"; tiles: PhotoTile[] }
  | {
      type: "prepared";
      uid: string;
      previewUrl: string;
      stripUrl: string;
      width: number;
      height: number;
      bytes: number;
    }
  | { type: "progress"; uid: string; percent: number }
  | { type: "uploaded"; uid: string; key: string; thumbKey: string }
  | { type: "failed"; uid: string; error: string }
  | { type: "retry"; uid: string; status: "preparing" | "uploading" }
  | { type: "remove"; uid: string }
  | { type: "reorder"; uid: string; to: number };

/** Moves one photo to position `to` (from 0). Out of range or unchanged returns the same list. AC-25. */
export function reorderTiles(
  tiles: PhotoTile[],
  uid: string,
  to: number,
): PhotoTile[] {
  const from = tiles.findIndex((t) => t.uid === uid);
  if (from < 0 || to < 0 || to >= tiles.length || to === from) return tiles;
  const next = [...tiles];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

function reducer(tiles: PhotoTile[], action: Action): PhotoTile[] {
  const patch = (uid: string, change: Partial<PhotoTile>) =>
    tiles.map((t) => (t.uid === uid ? { ...t, ...change } : t));
  switch (action.type) {
    case "add":
      return [...tiles, ...action.tiles];
    case "prepared":
      return patch(action.uid, {
        status: "uploading",
        percent: 0,
        previewUrl: action.previewUrl,
        stripUrl: action.stripUrl,
        width: action.width,
        height: action.height,
        bytes: action.bytes,
      });
    case "progress":
      return patch(action.uid, { percent: action.percent });
    case "uploaded":
      return patch(action.uid, {
        status: "ready",
        percent: 100,
        key: action.key,
        thumbKey: action.thumbKey,
        error: undefined,
      });
    case "failed":
      return patch(action.uid, { status: "failed", error: action.error });
    case "retry":
      return patch(action.uid, {
        status: action.status,
        percent: 0,
        error: undefined,
      });
    case "remove":
      return tiles.filter((t) => t.uid !== action.uid);
    case "reorder":
      return reorderTiles(tiles, action.uid, action.to);
  }
}

function revokeUrls(tile: PhotoTile) {
  if (tile.previewUrl?.startsWith("blob:"))
    URL.revokeObjectURL(tile.previewUrl);
  if (tile.stripUrl?.startsWith("blob:")) URL.revokeObjectURL(tile.stripUrl);
}

class UploadError extends Error {
  constructor(
    message: string,
    /** Worth one automatic second try (a dropped connection), as opposed to a clear answer from the server. */
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

/** What the browser keeps for each photo but React state should not hold. */
type Internal = {
  file: File;
  main?: Blob;
  thumb?: Blob;
  xhrs: Set<XMLHttpRequest>;
  prepStarted: boolean;
  uploadStarted: boolean;
  removed: boolean;
};

const MAX_IN_FLIGHT = 3;
const PUT_TIMEOUT_MS = 5 * 60 * 1000;

function put(
  it: Internal,
  url: string,
  body: Blob,
  onProgress?: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    it.xhrs.add(xhr);
    xhr.open("PUT", url);
    // These two are part of the signed link, so they must be sent exactly as signed.
    xhr.setRequestHeader("Content-Type", "image/jpeg");
    xhr.setRequestHeader(
      "Cache-Control",
      "private, max-age=31536000, immutable",
    );
    xhr.timeout = PUT_TIMEOUT_MS;
    xhr.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable)
        onProgress((event.loaded / event.total) * 100);
    };
    xhr.onload = () => {
      it.xhrs.delete(xhr);
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else if (xhr.status === 403)
        reject(new UploadError(UPLOAD_MESSAGES.refused, true));
      else reject(new UploadError(UPLOAD_MESSAGES.network, true));
    };
    xhr.onerror = xhr.ontimeout = () => {
      it.xhrs.delete(xhr);
      reject(new UploadError(UPLOAD_MESSAGES.network, true));
    };
    xhr.onabort = () => {
      it.xhrs.delete(xhr);
      reject(new UploadError("aborted", false));
    };
    xhr.send(body);
  });
}

export function usePhotoUploads({
  momentId,
  token,
  initialTiles = [],
}: {
  momentId: string;
  token: string;
  initialTiles?: PhotoTile[];
}) {
  const [tiles, dispatch] = useReducer(reducer, initialTiles);
  const [notice, setNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const internals = useRef(new Map<string, Internal>());
  const preparing = useRef(false);
  const inFlight = useRef(0);
  const tilesRef = useRef(tiles);
  useEffect(() => {
    tilesRef.current = tiles;
  }, [tiles]);

  const sign = useCallback(
    async (it: Internal) => {
      let response: Response;
      try {
        response = await fetch("/api/uploads/sign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            momentId,
            token,
            size: it.main!.size,
            thumbSize: it.thumb!.size,
          }),
        });
      } catch {
        throw new UploadError(UPLOAD_MESSAGES.network, true);
      }
      if (response.status === 401)
        throw new UploadError(UPLOAD_MESSAGES.signedOut, false);
      if (response.status === 403)
        throw new UploadError(UPLOAD_MESSAGES.expired, false);
      if (response.status === 422)
        throw new UploadError(UPLOAD_MESSAGES.rejected, false);
      if (response.status === 429)
        throw new UploadError(UPLOAD_MESSAGES.tooMany, false);
      // A redirect or an HTML page means the session is gone.
      if (
        !response.ok ||
        !(response.headers.get("content-type") ?? "").includes("json")
      ) {
        throw new UploadError(
          response.redirected
            ? UPLOAD_MESSAGES.signedOut
            : UPLOAD_MESSAGES.network,
          !response.redirected,
        );
      }
      return (await response.json()) as {
        key: string;
        thumbKey: string;
        putUrl: string;
        thumbPutUrl: string;
      };
    },
    [momentId, token],
  );

  const upload = useCallback(
    async (uid: string) => {
      const it = internals.current.get(uid);
      if (!it?.main || !it.thumb) return;
      inFlight.current++;
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            // New links on every try (new keys), so a half written file is simply left behind.
            const links = await sign(it);
            if (it.removed) return;
            await put(it, links.putUrl, it.main, (percent) =>
              dispatch({ type: "progress", uid, percent }),
            );
            await put(it, links.thumbPutUrl, it.thumb);
            if (it.removed) return;
            dispatch({
              type: "uploaded",
              uid,
              key: links.key,
              thumbKey: links.thumbKey,
            });
            return;
          } catch (error) {
            if (it.removed) return;
            const known =
              error instanceof UploadError
                ? error
                : new UploadError(UPLOAD_MESSAGES.network, true);
            if (known.retryable && attempt === 0) continue;
            dispatch({ type: "failed", uid, error: known.message });
            return;
          }
        }
      } finally {
        inFlight.current--;
        setTick((n) => n + 1);
      }
    },
    [sign],
  );

  const prepare = useCallback(async (uid: string) => {
    const it = internals.current.get(uid);
    if (!it) return;
    preparing.current = true;
    try {
      const result = await preparePhoto(it.file);
      if (it.removed) return;
      it.main = result.main;
      it.thumb = result.thumb;
      dispatch({
        type: "prepared",
        uid,
        previewUrl: URL.createObjectURL(result.main),
        stripUrl: URL.createObjectURL(result.thumb),
        width: result.width,
        height: result.height,
        bytes: result.main.size,
      });
    } catch (error) {
      if (!it.removed) {
        dispatch({
          type: "failed",
          uid,
          error:
            error instanceof PrepareError
              ? error.message
              : PREPARE_MESSAGES.unreadable,
        });
      }
    } finally {
      preparing.current = false;
      setTick((n) => n + 1);
    }
  }, []);

  // The queue: runs after every change.
  useEffect(() => {
    if (!preparing.current) {
      const next = tiles.find(
        (t) =>
          t.status === "preparing" &&
          !internals.current.get(t.uid)?.prepStarted,
      );
      const it = next && internals.current.get(next.uid);
      if (next && it) {
        it.prepStarted = true;
        void prepare(next.uid);
      }
    }
    for (const t of tiles) {
      if (inFlight.current >= MAX_IN_FLIGHT) break;
      const it = internals.current.get(t.uid);
      if (t.status === "uploading" && it?.main && !it.uploadStarted) {
        it.uploadStarted = true;
        void upload(t.uid);
      }
    }
  }, [tiles, tick, prepare, upload]);

  // Leaving the page: stop uploads and free the preview pictures.
  useEffect(() => {
    const map = internals.current;
    return () => {
      for (const it of map.values()) {
        it.removed = true;
        it.xhrs.forEach((x) => x.abort());
      }
      for (const t of tilesRef.current) revokeUrls(t);
    };
  }, []);

  /** `rejected` counts dropped files that were not photos (spec 0014 AC-6). The hook owns the one notice. */
  const add = useCallback((files: File[], opts: { rejected?: number } = {}) => {
    const room = LIMITS.momentKeepsakesMax - tilesRef.current.length;
    const take = files.slice(0, Math.max(0, room));
    const rejected = opts.rejected ?? 0;
    const overLimit = files.length > take.length;
    setNotice(
      overLimit
        ? rejected > 0
          ? `${PHOTO_LIMIT_NOTICE} ${rejected === 1 ? "1 file was not a photo." : `${rejected} files were not photos.`}`
          : PHOTO_LIMIT_NOTICE
        : rejected > 0
          ? NOT_PHOTOS_NOTICE
          : null,
    );
    if (take.length === 0) return;
    const added = take.map((file): PhotoTile => {
      const uid = crypto.randomUUID();
      internals.current.set(uid, {
        file,
        xhrs: new Set(),
        prepStarted: false,
        uploadStarted: false,
        removed: false,
      });
      return {
        uid,
        name: file.name || "Photo",
        status: "preparing",
        percent: 0,
      };
    });
    dispatch({ type: "add", tiles: added });
  }, []);

  const retry = useCallback((uid: string) => {
    const it = internals.current.get(uid);
    if (!it) return;
    it.uploadStarted = false;
    if (!it.main) it.prepStarted = false;
    dispatch({
      type: "retry",
      uid,
      status: it.main ? "uploading" : "preparing",
    });
  }, []);

  const remove = useCallback((uid: string) => {
    const it = internals.current.get(uid);
    if (it) {
      it.removed = true;
      it.xhrs.forEach((x) => x.abort());
      internals.current.delete(uid);
    }
    const tile = tilesRef.current.find((t) => t.uid === uid);
    if (tile) revokeUrls(tile);
    setNotice(null);
    dispatch({ type: "remove", uid });
    setTick((n) => n + 1);
  }, []);

  const reorder = useCallback(
    (uid: string, to: number) => dispatch({ type: "reorder", uid, to }),
    [],
  );

  /** The save found photo number `index` (from 0) missing in storage: let the person retry it. */
  const markMissing = useCallback((index: number, message: string) => {
    const tile = tilesRef.current[index];
    if (!tile) return;
    const it = internals.current.get(tile.uid);
    if (it) it.uploadStarted = true; // keep the queue from restarting it before Retry
    dispatch({ type: "failed", uid: tile.uid, error: message });
  }, []);

  const pending = tiles.filter(
    (t) => t.status === "preparing" || t.status === "uploading",
  ).length;
  const failed = tiles.filter((t) => t.status === "failed").length;

  return {
    tiles,
    notice,
    add,
    retry,
    remove,
    reorder,
    markMissing,
    pending,
    failed,
  };
}
