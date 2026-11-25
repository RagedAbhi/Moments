"use client";

import { useActionState, useState } from "react";
import { cancelInviteAction, createInviteAction } from "@/app/actions/circle";
import { LocalDate } from "@/components/auth/local-date";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { OneTimeLink } from "@/components/ui/one-time-link";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/form-state";
import { ResendInvite } from "./invite-by-email";
import { useCircleAction } from "./use-circle-action";

/**
 * Makes a one time link and shows it once. The link lives only in this component, never in the
 * address, a cookie or the server props, so a refresh loses it by design (AC-6).
 */
export function CreateInvite() {
  const [state, action] = useActionState(createInviteAction, initialFormState);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const link = state.link && state.link !== dismissed ? state.link : null;

  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-col gap-3">
        <Banner tone="danger">
          {state.message && !state.link ? state.message : undefined}
        </Banner>
        <SubmitButton busyLabel="Making a link…">
          Make an invite link
        </SubmitButton>
      </form>
      {link ? (
        <Banner tone="success">
          Your invite link is ready. Copy it below and send it.
        </Banner>
      ) : null}
      {link ? (
        <OneTimeLink
          name="invite-link"
          label="Your invite link"
          link={link}
          shareTitle="Join me on Moments"
          onDismiss={() => setDismissed(link)}
          intro={
            <>
              Send this link to someone who is not in Moments yet. It works
              once. It stops working on{" "}
              {state.expiresAt ? (
                <LocalDate iso={state.expiresAt} />
              ) : (
                "the expiry date"
              )}
              . You become friends once they confirm their email.
            </>
          }
          footnote="This link is shown only once. If you lose it, cancel it below and make a new one."
        />
      ) : null}
    </div>
  );
}

export type OpenInviteView = {
  id: string;
  createdAt: string;
  expiresAt: string;
  /** Set for an invite sent by email (spec 0020). */
  email?: string;
  /** False when the mail could not be sent, so the row offers Try again. */
  sent?: boolean;
};

/** One open link: when it was made, when it stops working, and Cancel. Never the link itself. */
export function InviteRow({ invite }: { invite: OpenInviteView }) {
  const [, action, pending] = useCircleAction(cancelInviteAction);
  return (
    <li className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 text-sm">
        {invite.email ? (
          <p className="truncate font-medium">{invite.email}</p>
        ) : null}
        <p>
          {invite.email ? (invite.sent ? "Sent " : "Not sent, made ") : "Made "}
          <LocalDate iso={invite.createdAt} />
        </p>
        <p className="text-muted">
          Works until <LocalDate iso={invite.expiresAt} />
        </p>
      </div>
      {invite.email ? (
        <ResendInvite inviteId={invite.id} sent={invite.sent ?? false} />
      ) : null}
      <form action={action}>
        <input type="hidden" name="inviteId" value={invite.id} />
        <Button
          type="submit"
          variant="secondary"
          busy={pending}
          aria-label={invite.email ? "Cancel this invite" : "Cancel this invite link"}
        >
          Cancel
        </Button>
      </form>
    </li>
  );
}
