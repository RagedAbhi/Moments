import type { Metadata } from "next";
import { Suspense } from "react";
import { DeleteAccountForm } from "@/components/settings/delete-account-form";
import { SubPage } from "@/components/settings/sub-page";
import { accountUndoDays, retentionDays } from "@/lib/data/rules";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Delete my account" };

async function Content() {
  await verifySession();
  return (
    <SubPage title="Delete my account">
      <DeleteAccountForm keepDays={retentionDays()} undoDays={accountUndoDays()} />
    </SubPage>
  );
}

export default function DeleteAccountPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
