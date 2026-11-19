import type { Metadata } from "next";
import { Suspense } from "react";
import { SignOutOthersForm } from "@/components/auth/forms";
import { SubPage } from "@/components/settings/sub-page";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Devices" };

async function Content() {
  await verifySession();
  return (
    <SubPage
      title="Devices"
      intro="Signed in somewhere you no longer use? This signs out every other device and keeps this one."
    >
      <SignOutOthersForm />
    </SubPage>
  );
}

export default function DevicesPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
