import { LocalDate } from "@/components/auth/local-date";
import { Avatar } from "@/components/ui/avatar";
import type { EchoAccess } from "@/lib/data/echoes";
import type { EchoView } from "@/lib/data/moments";
import { MESSAGES, formerFriendLine } from "@/lib/messages";
import { EchoDelete } from "./echo-delete";
import { EchoLike } from "./echo-like";

/** Up to three names, then "and others" (spec 0009 AC-8). */
function nameList(names: string[]): string {
  const shown = names.slice(0, 3).join(", ");
  return names.length > 3 ? `${shown} and others` : shown;
}

/**
 * The Echoes under a Moment (spec 0009 AC-1, AC-3, AC-8, AC-10, AC-12). Plain server markup, with the box and
 * the delete buttons as small client pieces. What shows in place of the box depends on `access`.
 */
export function EchoesSection({
  momentId,
  momentAuthorId,
  authorName,
  echoes,
  viewerId,
  viewerName,
  access,
}: {
  momentId: string;
  momentAuthorId: string;
  authorName: string;
  echoes: EchoView[];
  viewerId: string;
  viewerName: string;
  access: EchoAccess;
}) {
  // The people whose Echoes mention the viewer, for the line shown to a reader who is not a Companion.
  const mentionedBy = [
    ...new Set(
      echoes
        .filter((e) => e.mentions.some((m) => m.id === viewerId))
        .map((e) => e.author.displayName),
    ),
  ];

  return (
    <section aria-labelledby="echoes" className="flex flex-col gap-4">
      <h2 id="echoes" className="sr-only scroll-mt-20">
        Echoes ({echoes.length})
      </h2>

      {access === "reader_only" && mentionedBy.length > 0 ? (
        <p className="text-sm text-muted">
          You can read this Moment because {nameList(mentionedBy)} mentioned you
          in an Echo.
        </p>
      ) : null}

      {echoes.length === 0 ? (
        <p className="py-10 text-center text-muted">No Echoes yet.</p>
      ) : (
        <ol className="flex flex-col gap-4">
          {echoes.map((echo) => {
            const own = echo.author.id === viewerId;
            const canRemove = own || momentAuthorId === viewerId;
            return (
              <li
                key={echo.id}
                className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4"
              >
                <div className="flex items-center gap-3">
                  <Avatar {...echo.author} size={36} labelled={false} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {own ? "You" : echo.author.displayName}
                    </p>
                    <p className="text-sm text-muted">
                      <LocalDate iso={echo.createdAt.toISOString()} time />
                    </p>
                  </div>
                  {canRemove ? (
                    <EchoDelete
                      momentId={momentId}
                      echoId={echo.id}
                      authorName={echo.author.displayName}
                      own={own}
                    />
                  ) : null}
                </div>
                <p className="whitespace-pre-line break-words">{echo.text}</p>
                {echo.mentions.length > 0 ? (
                  <p className="text-sm text-muted">
                    Mentioned:{" "}
                    {echo.mentions
                      .map((m) => (m.id === viewerId ? "You" : m.displayName))
                      .join(", ")}
                  </p>
                ) : null}
                <EchoLike
                  momentId={momentId}
                  echoId={echo.id}
                  viewer={{ id: viewerId, displayName: viewerName }}
                  authorName={authorName}
                  initial={echo.likedBy}
                  canLike={access === "can_add" || access === "full"}
                />
              </li>
            );
          })}
        </ol>
      )}

      {access === "not_friend_of_author" ? (
        <p className="text-muted">{formerFriendLine(authorName)}</p>
      ) : access === "full" ? (
        <p className="text-muted">{MESSAGES.echoFull}</p>
      ) : null}
    </section>
  );
}
