"use client";

import { resendInviteEmailAction } from "@/app/actions/circle";
import { useCircleAction } from "@/components/circle/use-circle-action";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import type { InviteOutcome } from "@/lib/data/invite-mail";
import { MESSAGES } from "@/lib/messages";

// Spec 0020 AC-12. Shown after a Moment is shared with invitees, only when at least one invite could not be sent.
// The Moment is already saved. Each failed address gets a Try again, which makes a new invite and mails it.

const WHY: Record<Exclude<InviteOutcome["status"], "sent" | "failed">, string> = {
  invalid: MESSAGES.inviteEmailInvalid,
  throttled: MESSAGES.inviteEmailThrottled,
  exists: MESSAGES.inviteEmailExists,
  already_sent: MESSAGES.inviteEmailAlreadySent,
  limit: MESSAGES.inviteEmailLimit,
  moment_full: MESSAGES.inviteEmailMomentFull,
};

function Row({ outcome }: { outcome: InviteOutcome }) {
  const [state, action, pending] = useCircleAction(resendInviteEmailAction, { toast: false });
  const sent = outcome.status === "sent" || Boolean(state.ok);

  return (
    <li className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate font-medium">{outcome.email}</p>
        <p className={sent ? "text-muted" : "text-danger"}>
          {sent
            ? "Invite sent."
            : outcome.status === "failed"
              ? `We could not send the invite to ${outcome.email}.`
              : WHY[outcome.status]}
        </p>
        {!sent && state.message && !state.ok ? <p className="text-danger">{state.message}</p> : null}
      </div>
      {!sent && outcome.status === "failed" && outcome.inviteId ? (
        <form action={action}>
          <input type="hidden" name="inviteId" value={outcome.inviteId} />
          <Button type="submit" variant="secondary" busy={pending}>
            Try again
          </Button>
        </form>
      ) : null}
    </li>
  );
}

export function InviteResults({ results, onDone }: { results: InviteOutcome[]; onDone: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <Banner tone="success">Your Moment is shared.</Banner>
      <h2 className="font-serif text-title font-semibold tracking-tight">Some invites need a look</h2>
      <ul className="divide-y divide-border">
        {results.map((outcome) => (
          <Row key={outcome.email} outcome={outcome} />
        ))}
      </ul>
      <div>
        <Button onClick={onDone}>Done</Button>
      </div>
    </div>
  );
}
