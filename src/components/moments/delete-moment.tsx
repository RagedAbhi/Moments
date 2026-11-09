"use client";

import { useState, useTransition } from "react";
import { deleteMomentAction } from "@/app/actions/moments";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

/** Shown to the author only (spec 0006 AC-16). Asks first; the Moment and its photos go for everyone. */
export function DeleteMoment({ id, title }: { id: string; title: string }) {
  const [open, setOpen] = useState(false);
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
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        Delete
      </Button>
      <Dialog open={open} onClose={() => (pending ? undefined : setOpen(false))} title="Delete this Moment?">
        <p className="text-muted">
          “{title}” and all its photos will be deleted for everyone who was there. This cannot be undone.
        </p>
        {error ? <Banner tone="danger">{error}</Banner> : null}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="quiet" onClick={() => setOpen(false)} disabled={pending}>
            Keep it
          </Button>
          <Button variant="danger" onClick={confirm} busy={pending}>
            {pending ? "Deleting…" : "Delete Moment"}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
