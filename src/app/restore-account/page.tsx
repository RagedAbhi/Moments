import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RestoreForm } from "@/components/auth/restore-form";
import { AuthShell } from "@/components/shell/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { readRestoreCookie } from "@/lib/restore-session";

export const metadata: Metadata = { title: "Restore my account" };

async function Content() {
  // Only a person who just gave the right username and password has the cookie. Anyone else goes to sign in.
  if (!(await readRestoreCookie())) redirect("/sign-in");
  return (
    <AuthShell
      title="Welcome back"
      intro="Your account was deleted, and you can still undo it. Press Restore to bring back your Moments and your Circle."
      back="/sign-in"
      footer={
        <p>
          Not now?{" "}
          <TextLink href="/sign-in" standalone>
            Back to sign in
          </TextLink>
        </p>
      }
    >
      <RestoreForm />
    </AuthShell>
  );
}

export default function RestoreAccountPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
