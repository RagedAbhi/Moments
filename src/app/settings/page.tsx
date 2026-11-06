import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { signOut } from "@/app/actions/auth";
import { ChangePasswordForm, EmailForm, SignOutOthersForm } from "@/components/auth/forms";
import { SubmitButton } from "@/components/auth/ui";
import { getEmailStatus } from "@/lib/data/auth-flows";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <Settings />
    </Suspense>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

async function Settings() {
  const viewer = await verifySession();
  const email = await getEmailStatus(viewer.id);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between gap-4">
        <Link href="/" className="text-sm font-medium text-accent underline underline-offset-4">
          Back to the Hearth
        </Link>
        <p className="text-sm text-muted">Signed in as {viewer.username}</p>
      </header>
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>

      <Section title="Email">
        <p className="text-muted">
          {email.verified
            ? `Your email is ${email.email}. It can be used to reset your password.`
            : "You have no verified email. Add one so you can reset a lost password yourself."}
        </p>
        {email.pendingAddress ? (
          <p role="status" className="text-sm">
            Waiting for you to open the link we sent to {email.pendingAddress}.
          </p>
        ) : null}
        <EmailForm />
      </Section>

      <Section title="Change password">
        <ChangePasswordForm />
      </Section>

      <Section title="Devices">
        <p className="text-muted">Signed in somewhere you no longer use? This signs out every other device and keeps this one.</p>
        <SignOutOthersForm />
      </Section>

      <form action={signOut}>
        <SubmitButton variant="quiet" busyLabel="Signing out…">
          Sign out
        </SubmitButton>
      </form>
    </main>
  );
}
