import Link from "next/link";
import { cn } from "@/lib/cn";
import { AvatarStack, type Person } from "./avatar";
import { PinIcon } from "./icons";
import { Photo, PhotoPlaceholder } from "./photo";

export type MomentCardProps = {
  id: string;
  title: string;
  /** A calendar date. It is shown as that date in UTC, so no viewer's time zone shifts it a day. */
  eventDate: Date | string;
  place?: string;
  story?: string;
  /** The first Keepsake photo, a signed R2 link. */
  photoUrl?: string;
  photoCount: number;
  companions: Person[];
  href: string;
  className?: string;
};

const formatEventDate = (date: Date | string) =>
  new Date(date).toLocaleDateString("en", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** One Moment in a list. The whole card is a single link: the title link stretches over it. */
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
        "transition-[transform,box-shadow] duration-(--duration-base) ease-(--ease-soft)",
        "motion-safe:hover:-translate-y-0.5 hover:shadow-glow has-[a:focus-visible]:shadow-glow",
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
        <h3 className="line-clamp-2 font-serif text-h3 font-semibold">
          <Link
            href={href}
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-offset-[-2px]"
          >
            {title}
          </Link>
        </h3>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <time dateTime={new Date(eventDate).toISOString().slice(0, 10)}>
            {formatEventDate(eventDate)}
          </time>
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
