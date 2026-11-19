import Link from "next/link";
import { Photo, PhotoPlaceholder } from "@/components/ui/photo";
import { cn } from "@/lib/cn";
import type { FeedPhoto } from "@/lib/hearth";

function Cell({
  photo,
  href,
  more = 0,
  className,
  label,
}: {
  photo: FeedPhoto;
  href: string;
  /** Photos past the first three, shown as "+N" on the last cell. */
  more?: number;
  className?: string;
  /** The link name. Only the first cell has one; the others are skipped by the keyboard and screen readers. */
  label?: string;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      tabIndex={label ? undefined : -1}
      className={cn(
        "relative block overflow-hidden rounded-2xl bg-border",
        className,
      )}
    >
      {photo.url ? (
        <Photo src={photo.url} alt="" seed={photo.id} fit="fill" />
      ) : (
        <PhotoPlaceholder seed={photo.id} className="size-full" />
      )}
      {more > 0 ? (
        <span className="absolute inset-0 flex items-center justify-center bg-scrim text-lg font-semibold text-on-scrim">
          +{more}
        </span>
      ) : null}
    </Link>
  );
}

/**
 * The feed's photos (spec 0018 AC-10): two photos side by side, or a large one on the left with two stacked on the
 * right and "+N" on the last when there are more than three. Each cell opens the Moment. A single photo uses the
 * carousel instead.
 */
export function PostMosaic({
  photos,
  href,
  title,
}: {
  photos: FeedPhoto[];
  href: string;
  title: string;
}) {
  const label = `Open ${title}, ${photos.length} photos`;
  if (photos.length === 2) {
    return (
      <div className="mx-4 grid aspect-[4/3] grid-cols-2 gap-2 sm:mx-0">
        <Cell photo={photos[0]} href={href} label={label} />
        <Cell photo={photos[1]} href={href} />
      </div>
    );
  }
  return (
    <div className="mx-4 grid aspect-[4/3] grid-cols-[1.6fr_1fr] grid-rows-2 gap-2 sm:mx-0">
      <Cell
        photo={photos[0]}
        href={href}
        label={label}
        className="row-span-2"
      />
      <Cell photo={photos[1]} href={href} />
      <Cell photo={photos[2]} href={href} more={photos.length - 3} />
    </div>
  );
}
