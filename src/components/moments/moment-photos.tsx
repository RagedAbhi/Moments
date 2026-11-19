"use client";

import { useEffect, useRef, useState } from "react";
import { fullPhotoUrlAction } from "@/app/actions/moments";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Photo } from "@/components/ui/photo";
import type { FeedPhoto } from "@/lib/hearth";

/**
 * The full screen photo viewer (spec 0006 AC-14, AC-15), opened from the "Open photos" button on a Moment's
 * post (spec 0010 AC-16). Small links come with the post. The full size link is asked for only when a photo is
 * opened, so a page view signs few links. `index` is the open photo, or null when closed.
 */
export function PhotoViewer({
  momentId,
  photos,
  index,
  onIndex,
}: {
  momentId: string;
  photos: FeedPhoto[];
  index: number | null;
  onIndex: (next: number | null) => void;
}) {
  const [urls, setUrls] = useState<Record<string, string | null>>({});
  const asked = useRef(new Set<string>());

  const current = index === null ? null : photos[index];

  useEffect(() => {
    if (!current || asked.current.has(current.key)) return;
    asked.current.add(current.key);
    fullPhotoUrlAction(momentId, current.key)
      .then((url) => setUrls((prev) => ({ ...prev, [current.key]: url })))
      .catch(() => setUrls((prev) => ({ ...prev, [current.key]: null })));
  }, [current, momentId]);

  const go = (step: number) =>
    onIndex(index === null ? index : Math.min(photos.length - 1, Math.max(0, index + step)));
  // Until the large picture arrives (or if it cannot), the small one stands in.
  const shownUrl = current ? (urls[current.key] ?? current.url ?? "") : "";

  return (
    <Dialog
      open={index !== null}
      onClose={() => onIndex(null)}
      title={current ? `Photo ${index! + 1} of ${photos.length}` : "Photo"}
      wide
    >
      {current ? (
        <div
          className="flex flex-col gap-3"
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") go(-1);
            if (event.key === "ArrowRight") go(1);
          }}
        >
          <Photo key={shownUrl} src={shownUrl} alt="" fit="whole" seed={current.id} />
          <div className="flex items-center justify-between gap-3">
            <Button variant="secondary" onClick={() => go(-1)} disabled={index === 0}>
              Previous
            </Button>
            <Button variant="secondary" onClick={() => go(1)} disabled={index === photos.length - 1}>
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
