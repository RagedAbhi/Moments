import Link from "next/link";
import { cn } from "@/lib/cn";
import { formatEventDate } from "@/lib/event-date";
import { momentLabel } from "@/lib/moment-label";
import { AvatarStack, type Person } from "./avatar";
import { PinIcon } from "./icons";
import { Photo, PhotoPlaceholder } from "./photo";

export type MomentCardProps = {
  id: string;
  title: string;
  /** The stored event date text: `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. It is shown as given, whatever the viewer's time zone. */
  eventDate: string;
  place?: string;
  story?: string;
  /** The first Keepsake photo, a signed storage link. */
  photoUrl?: string;
  photoCount: number;
  companions: Person[];
  href: string;
  className?: string;
};

/**
 * The compact Moment card for lists (spec 0004, restyled by spec 0013 AC-14): a cover, a serif title, a muted date
 * line, a short story and who was there. The whole card is a single link: the title link stretches over it.
 * The Hearth uses the larger `Post` instead.
 */
export function MomentCard({
  id,
  title,
  eventDate,
  place,
  story,
  photoUrl,
  photoCount,
  companions,
  href,
  className,
}: MomentCardProps) {
  const more = photoCount - 1;
  return (
    <article
      className={cn(
        "group relative overflow-hidden rounded-lg border border-border bg-card",
        "transition-[transform,box-shadow] duration-(--duration-base) ease-(--ease-settle)",
        "motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.985] hover:shadow-elevation-1 has-[a:focus-visible]:shadow-elevation-1",
        className,
      )}
    >
      <div className="relative">
        {photoUrl ? (
          <Photo src={photoUrl} alt="" seed={id} />
        ) : (
          <PhotoPlaceholder seed={id} className="aspect-[4/3] w-full" />
        )}
        {more > 0 ? (
          <span className="absolute right-2 top-2 rounded-sm bg-scrim px-2 py-0.5 text-xs font-semibold text-on-scrim">
            +{more}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-2 p-4">
        <h3 className="line-clamp-2 font-serif text-h3 font-medium">
          <Link
            href={href}
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-offset-[-2px]"
          >
            {momentLabel(title, eventDate)}
          </Link>
        </h3>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <time dateTime={eventDate}>{formatEventDate(eventDate)}</time>
          {place ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <PinIcon className="size-4 shrink-0" />
              <span className="truncate">{place}</span>
            </span>
          ) : null}
        </p>
        {story ? <p className="line-clamp-2 text-sm">{story}</p> : null}
        {companions.length ? (
          <div className="pt-1">
            <AvatarStack people={companions} />
          </div>
        ) : null}
      </div>
    </article>
  );
}
