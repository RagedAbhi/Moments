import type { Metadata } from "next";
import { Suspense } from "react";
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
      intro="For someone who is not in Moments yet. You make a link and send it by message or email. It works once and stops working after 7 days. You become friends once they confirm their email."
    >
      <CreateInvite />
      {invites.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h2 className="font-sans text-label font-medium uppercase text-muted">
            Open links
          </h2>
          <ul className="divide-y divide-border">
            {invites.map((invite) => (
              <InviteRow
                key={invite.id}
                invite={{
                  id: invite.id,
                  createdAt: invite.createdAt.toISOString(),
                  expiresAt: invite.expiresAt.toISOString(),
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
