"use client";

import { useState, useTransition } from "react";
import { deleteMomentAction } from "@/app/actions/moments";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

/**
 * The confirm dialog for deleting a Moment (spec 0006 AC-16). Asks first; the Moment and its photos go for
 * everyone. Success redirects, so only a failure comes back with a message. Used by the Moment page button and by
 * the feed post's options menu (spec 0013 AC-6).
 */
export function DeleteMomentDialog({
  id,
  title,
  open,
  onClose,
  returnFocus,
}: {
  id: string;
  title: string;
  open: boolean;
  onClose: () => void;
  returnFocus?: () => HTMLElement | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function confirm() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await deleteMomentAction(id);
        // Success redirects; only a failure comes back with a message.
        if (result?.message) setError(result.message);
      } catch {
        setError("Could not delete. Check your connection and try again.");
      }
    });
  }

  return (
    <Dialog
      open={open}
      onClose={() => (pending ? undefined : onClose())}
      title="Delete this Moment?"
      returnFocus={returnFocus}
    >
      <p className="text-muted">
        “{title}” and all its photos will be deleted for everyone who was there. This cannot be undone.
      </p>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="quiet" onClick={onClose} disabled={pending}>
          Keep it
        </Button>
        <Button variant="danger" onClick={confirm} busy={pending}>
          {pending ? "Deleting…" : "Delete Moment"}
        </Button>
      </div>
    </Dialog>
  );
}

/** Shown to the author only (spec 0006 AC-16). */
export function DeleteMoment({ id, title }: { id: string; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        Delete
      </Button>
      <DeleteMomentDialog id={id} title={title} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
