"use client";

import { useState } from "react";
import { respondRequestAction, sendRequestAction } from "@/app/actions/circle";
import { Button } from "@/components/ui/button";
import { TextLink } from "@/components/ui/text-link";
import type { PersonStatus } from "@/lib/form-state";
import { useCircleAction } from "./use-circle-action";

/**
 * What a signed in person sees when they open someone else's invite link (spec 0005 AC-8). The link
 * is not used up. The only things they can do are the same two actions the Circle page offers.
 */
export function InviteLanding({
  inviter,
  initial,
}: {
  inviter: { id: string; displayName: string };
  initial: PersonStatus;
}) {
  const [status, setStatus] = useState<PersonStatus>(initial);
  const onResult = (result: { status?: PersonStatus }) => {
    if (result.status) setStatus(result.status);
  };
  const [, send, sending] = useCircleAction(sendRequestAction, { onResult });
  const [, accept, accepting] = useCircleAction(respondRequestAction, {
    onResult,
  });
  const hidden = <input type="hidden" name="personId" value={inviter.id} />;

  return (
    <div className="flex flex-col gap-4">
      {status === "self" ? <p>This is your own invite link.</p> : null}
      {status === "accepted" ? <p>You are already friends.</p> : null}
      {status === "sent" ? <p>Request already sent.</p> : null}
      {status === "received" ? (
        <form action={accept} className="flex flex-col gap-3">
          {hidden}
          <input type="hidden" name="accept" value="true" />
          <p>{inviter.displayName} already asked you.</p>
          <Button type="submit" busy={accepting}>
            Accept
          </Button>
        </form>
      ) : null}
      {status === "none" ? (
        <form action={send} className="flex flex-col gap-3">
          {hidden}
          <Button type="submit" busy={sending}>
            Send request
          </Button>
        </form>
      ) : null}
      <TextLink href="/circle" standalone>
        Go to your Circle
      </TextLink>
    </div>
  );
}
