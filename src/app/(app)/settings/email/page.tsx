import type { Metadata } from "next";
import { Suspense } from "react";
import { EmailForm } from "@/components/auth/forms";
import { SubPage } from "@/components/settings/sub-page";
import { Banner } from "@/components/ui/banner";
import { getEmailStatus } from "@/lib/data/auth-flows";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Email address" };

async function Content() {
  const viewer = await verifySession();
  const email = await getEmailStatus(viewer.id);
  return (
    <SubPage
      title="Email address"
      intro={
        email.verified
          ? `Your email is ${email.email}. It can be used to reset your password.`
          : "You have no verified email. Add one so you can reset a lost password yourself."
      }
    >
      {email.pendingAddress ? (
        <Banner tone="info">Waiting for you to open the link we sent to {email.pendingAddress}.</Banner>
      ) : null}
      <EmailForm />
    </SubPage>
  );
}

export default function EmailPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
