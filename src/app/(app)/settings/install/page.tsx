import type { Metadata } from "next";
import { Suspense } from "react";
import { InstallCard } from "@/components/install/install-card";
import { SubPage } from "@/components/settings/sub-page";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Install Moments" };

async function Content() {
  await verifySession();
  return (
    <SubPage title="Install Moments">
      <InstallCard />
    </SubPage>
  );
}

export default function InstallPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
