"use client";

import { useState } from "react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

/** Buttons that open the dialog and toasts, so they can be tried in whichever theme is active. */
export function OverlayDemo() {
  const [open, setOpen] = useState(false);
  const { show } = useToast();
  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Open dialog
      </Button>
      <Button
        variant="secondary"
        onClick={() => show({ message: "Moment saved.", tone: "success" })}
      >
        Success toast
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          show({
            message: "Here is something to know.",
            tone: "info",
            id: "info-demo",
          })
        }
      >
        Info toast (replaces itself)
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          show({ message: "That did not work. Try again.", tone: "danger" })
        }
      >
        Error toast
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Remove from Shared with?"
      >
        <p className="text-muted">
          They will no longer see this Moment. You can add them again later.
        </p>
        <Banner tone="info">
          Toasts hide behind a dialog, so messages inside one use a banner.
        </Banner>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Keep them
          </Button>
          <Button variant="danger" onClick={() => setOpen(false)}>
            Remove
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
