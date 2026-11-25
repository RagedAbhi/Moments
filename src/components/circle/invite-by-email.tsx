"use client";

import { addFriendByEmailAction, resendInviteEmailAction, sendInviteEmailAction } from "@/app/actions/circle";
import { LocalDate } from "@/components/auth/local-date";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useCircleAction } from "./use-circle-action";

/**
 * Spec 0020 AC-1 to AC-3, AC-10. Asks for an email address and sends the invite for you. Used in Settings beside
 * the invite link, and in Circle search when no one matches. The mail is the first email (no Moment). When the
 * address already has an account, nothing is sent and the form offers Add as friend instead.
 */
export function InviteByEmail({ autoFocus = false }: { autoFocus?: boolean }) {
  const [state, action] = useCircleAction(sendInviteEmailAction, { toast: false });
  const [friend, friendAction] = useCircleAction(addFriendByEmailAction, { toast: false });
  const typed = state.values?.email ?? "";

  return (
    <div className="flex flex-col gap-3">
      <form
        // A sent invite clears the box, so the next address starts empty.
        key={state.sentTo ?? "form"}
        action={action}
        className="flex flex-col gap-3"
      >
        <Field
          label="Their email address"
          name="email"
          type="email"
          placeholder="name@example.com"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={254}
          required
          autoFocus={autoFocus}
          defaultValue={typed}
          error={state.errors?.email}
        />
        {state.message && !state.ok && !state.errors?.email ? <Banner tone="danger">{state.message}</Banner> : null}
        <SubmitButton busyLabel="Sending…">Send invite</SubmitButton>
      </form>

      {state.ok && state.sentTo ? (
        <Banner tone="success">
          {state.message}
          {state.expiresAt ? (
            <>
              {" "}
              The link works until <LocalDate iso={state.expiresAt} />.
            </>
          ) : null}
        </Banner>
      ) : null}

      {state.hasAccount ? (
        <form action={friendAction} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="email" value={typed} />
          <SubmitButton busyLabel="Sending…" variant="secondary">
            Add as friend
          </SubmitButton>
          {friend.message ? <p className="text-sm text-muted">{friend.message}</p> : null}
        </form>
      ) : null}
    </div>
  );
}

/**
 * AC-12, AC-14. Resend (or Try again) for one open emailed invite in the Settings list. It makes a new invite, so
 * the old one stops working. Refused with its own message when the invite was sent less than a day ago.
 */
export function ResendInvite({ inviteId, sent }: { inviteId: string; sent: boolean }) {
  const [state, action, pending] = useCircleAction(resendInviteEmailAction, { toast: "success" });
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="inviteId" value={inviteId} />
      <Button type="submit" variant="secondary" busy={pending} aria-label={sent ? "Resend this invite" : "Try sending this invite again"}>
        {sent ? "Resend" : "Try again"}
      </Button>
      {state.message && !state.ok ? <p className="max-w-48 text-right text-xs text-danger">{state.message}</p> : null}
    </form>
  );
}
