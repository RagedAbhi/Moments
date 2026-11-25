import type { Metadata } from "next";
import { Suspense } from "react";
import { InviteByEmail } from "@/components/circle/invite-by-email";
import { CreateInvite, InviteRow } from "@/components/circle/invites";
import { SubPage } from "@/components/settings/sub-page";
import { listOpenInvites } from "@/lib/data/invites";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Invite someone" };

async function Content() {
  const viewer = await verifySession();
  const invites = await listOpenInvites(viewer.id);
  return (
    <SubPage
      title="Invite someone"
      intro="For someone who is not in Moments yet. Send them an email, or make a link and send it yourself. Either way it works once and stops working after 7 days. You become friends once they confirm their email."
    >
      <div className="flex flex-col gap-2">
        <h2 className="font-sans text-label font-medium uppercase text-muted">
          Invite by email
        </h2>
        <InviteByEmail />
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="font-sans text-label font-medium uppercase text-muted">
          Or make a link
        </h2>
        <CreateInvite />
      </div>
      {invites.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h2 className="font-sans text-label font-medium uppercase text-muted">
            Open invites
          </h2>
          <ul className="divide-y divide-border">
            {invites.map((invite) => (
              <InviteRow
                key={invite.id}
                invite={{
                  id: invite.id,
                  createdAt: invite.createdAt.toISOString(),
                  expiresAt: invite.expiresAt.toISOString(),
                  email: invite.email,
                  sent: invite.sent,
                }}
              />
            ))}
          </ul>
        </div>
      ) : null}
    </SubPage>
  );
}

export default function InvitePage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
