import type { Metadata } from "next";
import { Suspense } from "react";
import { ChangePasswordForm } from "@/components/auth/forms";
import { SubPage } from "@/components/settings/sub-page";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Change password" };

async function Content() {
  await verifySession();
  return (
    <SubPage title="Change password">
      <ChangePasswordForm />
    </SubPage>
  );
}

export default function PasswordPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
