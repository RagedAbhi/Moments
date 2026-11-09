import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { signOut } from "@/app/actions/auth";
import {
  ChangePasswordForm,
  EmailForm,
  SignOutOthersForm,
} from "@/components/auth/forms";
import { InstallCard } from "@/components/install/install-card";
import { PageContainer } from "@/components/shell/page-container";
import { Banner } from "@/components/ui/banner";
import { Card } from "@/components/ui/card";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { SubmitButton } from "@/components/ui/submit-button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { getEmailStatus } from "@/lib/data/auth-flows";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <PageContainer width="feed">
          <Skeleton className="flex flex-col gap-4">
            <SkeletonBlock className="h-9 w-1/3" />
            <SkeletonBlock className="h-48 w-full" />
          </Skeleton>
        </PageContainer>
      }
    >
      <Settings />
    </Suspense>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-h3 font-sans">{title}</h2>
      {children}
    </Card>
  );
}

async function Settings() {
  const viewer = await verifySession();
  const email = await getEmailStatus(viewer.id);

  return (
    <PageContainer width="feed" className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1">Settings</h1>
        <p className="text-sm text-muted">Signed in as {viewer.username}</p>
      </header>

      <Section title="Appearance">
        <p className="text-muted">
          Dark is easy on the eyes in the evening. Light is brighter. Your
          choice is remembered on this device.
        </p>
        <ThemeToggle className="self-start" />
      </Section>

      <InstallCard />

      <Section title="Email">
        <p className="text-muted">
          {email.verified
            ? `Your email is ${email.email}. It can be used to reset your password.`
            : "You have no verified email. Add one so you can reset a lost password yourself."}
        </p>
        {email.pendingAddress ? (
          <Banner tone="info">
            Waiting for you to open the link we sent to {email.pendingAddress}.
          </Banner>
        ) : null}
        <EmailForm />
      </Section>

      <Section title="Change password">
        <ChangePasswordForm />
      </Section>

      <Section title="Devices">
        <p className="text-muted">
          Signed in somewhere you no longer use? This signs out every other
          device and keeps this one.
        </p>
        <SignOutOthersForm />
      </Section>

      <form action={signOut}>
        <SubmitButton variant="quiet" busyLabel="Signing out…">
          Sign out
        </SubmitButton>
      </form>
    </PageContainer>
  );
}
