"use client";

import { useEffect, useRef, useState } from "react";
import {
  loadEchoThreadAction,
  type EchoThreadItem,
} from "@/app/actions/echoes";
import { LocalDate } from "@/components/auth/local-date";
import {
  EchoComposer,
  type EchoAdded,
} from "@/components/echoes/echo-composer";
import { EchoLike } from "@/components/echoes/echo-like";
import { Avatar } from "@/components/ui/avatar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { LIMITS } from "@/lib/data/rules";
import type { FeedPost } from "@/lib/hearth";
import { MESSAGES, formerFriendLine } from "@/lib/messages";

type Thread =
  | { status: "loading" }
  | { status: "ok"; echoes: EchoThreadItem[]; canLike: boolean; viewer: { id: string; displayName: string } }
  | { status: "gone" }
  | { status: "error"; message: string };

/**
 * The thread inside the panel. It is keyed by a load number, so a new open or a new Echo starts it again in
 * the loading state and fetches. Plain text only: the words of an Echo are shown, never logged.
 */
function Thread({
  momentId,
  authorName,
  onGone,
  onSignedOut,
}: {
  momentId: string;
  authorName: string;
  onGone: () => void;
  onSignedOut: () => void;
}) {
  const [thread, setThread] = useState<Thread>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  // The callbacks change on every render of the parent; the load must not start again because of that.
  const callbacks = useRef({ onGone, onSignedOut });
  useEffect(() => {
    callbacks.current = { onGone, onSignedOut };
  });

  useEffect(() => {
    let live = true;
    loadEchoThreadAction(momentId)
      .then((result) => {
        if (!live) return;
        if (result.status === "ok")
          setThread({
            status: "ok",
            echoes: result.echoes,
            canLike: result.canLike,
            viewer: result.viewer,
          });
        else if (result.status === "gone") {
          setThread({ status: "gone" });
          callbacks.current.onGone();
        } else if (result.status === "signed_out")
          callbacks.current.onSignedOut();
        else setThread({ status: "error", message: result.message });
      })
      .catch(() => {
        if (live) setThread({ status: "error", message: MESSAGES.generic });
      });
    return () => {
      live = false;
    };
  }, [momentId, attempt]);

  if (thread.status === "loading") {
    return (
      <Skeleton className="flex flex-col gap-4" label="Loading Echoes">
        <SkeletonBlock className="h-10 w-full" />
        <SkeletonBlock className="h-10 w-4/5" />
        <SkeletonBlock className="h-10 w-3/5" />
      </Skeleton>
    );
  }
  if (thread.status === "gone")
    return <p className="text-muted">{MESSAGES.momentGone}</p>;
  if (thread.status === "error") {
    return (
      <Banner
        tone="danger"
        action={
          <Button
            variant="secondary"
            onClick={() => {
              setThread({ status: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        }
      >
        {thread.message}
      </Banner>
    );
  }
  if (thread.echoes.length === 0)
    return <p className="py-10 text-center text-muted">No Echoes yet.</p>;
  return (
    <ul className="flex max-h-[45dvh] flex-col gap-4 overflow-y-auto overscroll-contain">
      {thread.echoes.map((echo) => (
        <li key={echo.id} className="flex gap-3">
          <Avatar {...echo.author} size={28} labelled={false} />
          <div className="min-w-0 flex-1">
            <p className="text-sm">
              <span className="font-semibold">{echo.author.displayName}</span>{" "}
              <span className="text-muted">
                <LocalDate iso={echo.createdAt} time />
              </span>
            </p>
            <p className="whitespace-pre-line break-words">{echo.text}</p>
            {echo.photoCount > 0 ? (
              <p className="text-sm text-muted">
                {echo.photoCount} {echo.photoCount === 1 ? "photo" : "photos"},
                open the Moment to see {echo.photoCount === 1 ? "it" : "them"}
              </p>
            ) : null}
            <EchoLike
              momentId={momentId}
              echoId={echo.id}
              viewer={thread.viewer}
              authorName={authorName}
              initial={echo.likedBy}
              canLike={thread.canLike}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Spec 0013 AC-9: the one Echo panel of the feed. A Dialog (a bottom sheet on phones) with the thread and the Echo
 * field. It stays mounted when closed, so a half typed Echo is still there when the same post is opened again.
 * `post` is kept after closing for that reason. Errors show as banners inside, never as toasts.
 */
export function EchoPanel({
  post,
  open,
  loadKey,
  focusField,
  onClose,
  onAdded,
  onGone,
  onSignedOut,
}: {
  post: FeedPost | null;
  open: boolean;
  /** Changes on each open and after each added Echo, so the thread loads again. */
  loadKey: number;
  /** True when it was opened to write: the field gets focus once the dialog is open. */
  focusField: boolean;
  onClose: () => void;
  onAdded: (momentId: string, preview: EchoAdded) => void;
  onGone: (momentId: string) => void;
  onSignedOut: () => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [fullIds, setFullIds] = useState<Set<string>>(new Set());

  // The Dialog opens in its own effect, which runs before this one, so the field is visible here.
  useEffect(() => {
    if (open && focusField)
      body.current?.querySelector<HTMLElement>("textarea")?.focus();
  }, [open, focusField, loadKey]);

  const mayAdd =
    post !== null &&
    post.relation === "friend" &&
    !post.echoFull &&
    !fullIds.has(post.id);

  return (
    <Dialog open={open && post !== null} onClose={onClose} title="Echoes">
      <div ref={body} className="flex flex-col gap-4">
        {post ? (
          <>
            {open ? (
              <Thread
                key={`${post.id}:${loadKey}`}
                momentId={post.id}
                authorName={post.author.displayName}
                onGone={() => onGone(post.id)}
                onSignedOut={onSignedOut}
              />
            ) : null}
            {mayAdd ? (
              <EchoComposer
                key={post.id}
                momentId={post.id}
                authorName={post.author.displayName}
                variant="inline"
                onAdded={(preview) => {
                  if (preview.echoCount >= LIMITS.echoesPerMomentMax)
                    setFullIds((s) => new Set(s).add(post.id));
                  onAdded(post.id, preview);
                }}
                onGone={() => onGone(post.id)}
              />
            ) : post.relation === "former_friend" ? (
              <p className="text-sm text-muted">
                {formerFriendLine(post.author.displayName)}
              </p>
            ) : post.relation === "friend" ? (
              <p className="text-sm text-muted">{MESSAGES.echoFull}</p>
            ) : null}
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
