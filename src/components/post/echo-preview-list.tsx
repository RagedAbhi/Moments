import Link from "next/link";
import type { EchoPreview } from "@/lib/data/feed";
import { LIMITS } from "@/lib/data/rules";

/** Spec 0010 AC-11: the newest two Echoes, older first, cut to 2 lines, and a link to the rest. */
export function EchoPreviewList({
  echoes,
  echoCount,
  href,
  viewerId,
}: {
  echoes: EchoPreview[];
  echoCount: number;
  /** Where "View all" goes: the Moment page's Echo thread. */
  href: string;
  viewerId: string;
}) {
  if (echoes.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      {echoCount > LIMITS.feedEchoPreview ? (
        <Link
          href={`${href}#echoes`}
          className="inline-flex min-h-11 items-center self-start text-sm text-muted underline underline-offset-4 hover:text-foreground"
        >
          View all {echoCount} Echoes
        </Link>
      ) : null}
      <ul className="flex flex-col gap-1">
        {echoes.map((echo) => (
          <li key={echo.id} className="line-clamp-2 break-words text-sm">
            <span className="font-semibold">
              {echo.author.id === viewerId ? "You" : echo.author.displayName}
            </span>{" "}
            {echo.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
