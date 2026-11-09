"use client";

import { useEffect, useId } from "react";

// Spec 0010 AC-15: every composer on a page registers here while it holds unsent words or a chosen mention,
// and one `beforeunload` listener asks before the page is left. Links inside the app are not guarded.

const dirtyIds = new Set<string>();

function ask(event: BeforeUnloadEvent) {
  event.preventDefault();
}

function setDirty(id: string, dirty: boolean) {
  const had = dirtyIds.size > 0;
  if (dirty) dirtyIds.add(id);
  else dirtyIds.delete(id);
  const has = dirtyIds.size > 0;
  if (!had && has) window.addEventListener("beforeunload", ask);
  if (had && !has) window.removeEventListener("beforeunload", ask);
}

export function useLeaveGuard(dirty: boolean) {
  const id = useId();
  useEffect(() => {
    setDirty(id, dirty);
    return () => setDirty(id, false);
  }, [id, dirty]);
}

/** For tests: how many fields hold unsent content. */
export function dirtyCount() {
  return dirtyIds.size;
}
