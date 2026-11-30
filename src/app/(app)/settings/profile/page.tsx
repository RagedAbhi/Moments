import type { Metadata } from "next";
import { Suspense } from "react";
import { EditProfileForm } from "@/components/settings/edit-profile-form";
import { SubPage } from "@/components/settings/sub-page";
import { Avatar } from "@/components/ui/avatar";
import { getOwnFullName } from "@/lib/data/users";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Edit profile" };

async function Content() {
  const viewer = await verifySession();
  const fullName = await getOwnFullName(viewer.id);
  return (
    <SubPage title="Edit profile">
      <div className="flex justify-center">
        <Avatar id={viewer.id} displayName={viewer.displayName} size={96} labelled={false} />
      </div>
      <EditProfileForm displayName={viewer.displayName} fullName={fullName} username={viewer.username} />
    </SubPage>
  );
}

export default function EditProfilePage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
