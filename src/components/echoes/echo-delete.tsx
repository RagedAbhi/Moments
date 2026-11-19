"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteEchoAction } from "@/app/actions/echoes";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { MESSAGES } from "@/lib/messages";

/**
 * Delete (your own Echo) or Remove (someone else's, shown to the Moment's author) with a confirm
 * (spec 0009 AC-10). The Echo's author is not told when the Moment's author removes it.
 */
export function EchoDelete({
  momentId,
  echoId,
  authorName,
  own,
}: {
  momentId: string;
  echoId: string;
  authorName: string;
  own: boolean;
}) {
  const router = useRouter();
  const { show } = useToast();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const verb = own ? "Delete" : "Remove";

  function confirm() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await deleteEchoAction(momentId, echoId);
        if (result.status === "ok") {
          setOpen(false);
          show({
            message: MESSAGES.echoDeleted,
            tone: "success",
            id: "echo-deleted",
          });
          router.refresh();
        } else if (result.status === "signed_out") {
          setError(MESSAGES.sessionExpired);
        } else {
          setError(result.message);
        }
      } catch {
        setError(MESSAGES.echoDeleteFailed);
      }
    });
  }

  return (
    <>
      <Button
        variant="ghost"
        onClick={() => setOpen(true)}
        aria-label={`${verb} ${own ? "your" : `${authorName}'s`} Echo`}
      >
        {verb}
      </Button>
      <Dialog
        open={open}
        onClose={() => (pending ? undefined : setOpen(false))}
        title={
          own
            ? "Delete this Echo?"
            : `Remove ${authorName}'s Echo from this Moment?`
        }
      >
        <p className="text-muted">
          {own
            ? "Your Echo will be deleted for everyone. Anyone it mentioned loses access to this Moment unless another Echo mentions them. This cannot be undone."
            : `${authorName}'s Echo will be removed for everyone, and they will not be told. Anyone it mentioned loses access to this Moment unless another Echo mentions them. This cannot be undone.`}
        </p>
        {error ? <Banner tone="danger">{error}</Banner> : null}
        <div className="flex flex-wrap justify-end gap-3">
          <Button
            variant="secondary"
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Keep it
          </Button>
          <Button variant="danger" onClick={confirm} busy={pending}>
            {pending ? `${own ? "Deleting" : "Removing"}…` : `${verb} Echo`}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
