"use client";

import { useCallback, useRef, useState } from "react";
import { setLikeAction, type SetLikeResult } from "@/app/actions/likes";
import type { Person } from "@/components/ui/avatar";
import { MESSAGES, likeNotAllowed } from "@/lib/messages";

type Options = {
  momentId: string;
  viewer: Person;
  authorName: string;
  initial: Person[];
  /** Called when the Moment turns out to be gone. */
  onGone: () => void;
  onSignedOut?: () => void;
};

/**
 * Spec 0010 AC-6. The heart changes at once and the server is asked for the wanted state, never a toggle.
 * One request is in flight at a time. A press made while one waits only records the newest wanted state,
 * which is sent when the reply arrives, and an older reply never changes what is shown. A refusal or failure
 * puts the heart back to the last state the server confirmed and says why.
 */
export function useLike({ momentId, viewer, authorName, initial, onGone, onSignedOut }: Options) {
  const [likedBy, setLikedBy] = useState<Person[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const confirmed = useRef<Person[]>(initial);
  const wanted = useRef<boolean | null>(null);
  const inFlight = useRef(false);

  const liked = likedBy.some((p) => p.id === viewer.id);

  const reset = useCallback((next: Person[]) => {
    confirmed.current = next;
    setLikedBy(next);
  }, []);

  const pump = useCallback(async () => {
    inFlight.current = true;
    try {
      for (;;) {
        const target = wanted.current;
        if (target === null) return;
        const result: SetLikeResult = await setLikeAction(momentId, target).catch(
          (): SetLikeResult => ({ status: "error", message: MESSAGES.likeFailed }),
        );
        if (result.status === "ok") {
          confirmed.current = result.likedBy;
          if (wanted.current === target) {
            wanted.current = null;
            setLikedBy(result.likedBy);
            return;
          }
          continue; // a newer press is waiting: send it, show nothing from this older reply
        }
        // Anything else stops the queue and puts the heart back to what the server last confirmed.
        wanted.current = null;
        setLikedBy(confirmed.current);
        if (result.status === "gone") onGone();
        else if (result.status === "signed_out") {
          setError(MESSAGES.likeSignedOut);
          onSignedOut?.();
        } else if (result.status === "error")
          setError(result.code === "not_allowed" ? likeNotAllowed(authorName) : result.message);
        return;
      }
    } finally {
      inFlight.current = false;
    }
  }, [momentId, authorName, onGone, onSignedOut]);

  /** Ask for a state. Shows it now, sends it when no request is waiting. */
  const setWanted = useCallback(
    (next: boolean) => {
      setError(null);
      wanted.current = next;
      setLikedBy((current) => {
        const has = current.some((p) => p.id === viewer.id);
        if (next && !has) return [viewer, ...current];
        if (!next && has) return current.filter((p) => p.id !== viewer.id);
        return current;
      });
      if (!inFlight.current) void pump();
    },
    [pump, viewer],
  );

  return { likedBy, liked, error, setWanted, reset };
}
