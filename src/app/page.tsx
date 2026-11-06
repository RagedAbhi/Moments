import { Suspense } from "react";
import { signOut } from "@/app/actions/auth";
import { ResetNotice } from "@/components/auth/reset-notice";
import { SubmitButton } from "@/components/auth/ui";
import { verifySession } from "@/lib/session";

// A stub Hearth (spec 0003, build task 5): it shows who is signed in and the password reset notice.
// The Hearth feature (scope 6) replaces the body of this page.

export default function HearthPage() {
  return (
    <Suspense fallback={null}>
      <Hearth />
    </Suspense>
  );
}

async function Hearth() {
  const viewer = await verifySession();
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between gap-4">
        <p className="text-sm font-semibold uppercase tracking-widest text-accent">Moments</p>
        <nav className="flex items-center gap-4 text-sm">
          <a href="/settings" className="font-medium text-accent underline underline-offset-4">
            Settings
          </a>
          <form action={signOut}>
            <SubmitButton variant="quiet" busyLabel="Signing out…">
              Sign out
            </SubmitButton>
          </form>
        </nav>
      </header>
      <ResetNotice userId={viewer.id} />
      <h1 className="text-3xl font-semibold tracking-tight">Welcome, {viewer.displayName}</h1>
      <p className="text-muted">
        The Hearth is empty. Add friends to start sharing Moments. Adding an email in settings means you can always
        reset a lost password yourself.
      </p>
    </main>
  );
}
