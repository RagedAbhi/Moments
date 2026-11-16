import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { signOut } from "@/app/actions/auth";
import {
  ChangePasswordForm,
  EmailForm,
  SignOutOthersForm,
} from "@/components/auth/forms";
import { CreateInvite, InviteRow } from "@/components/circle/invites";
import { InstallCard } from "@/components/install/install-card";
import { PageContainer } from "@/components/shell/page-container";
import { Banner } from "@/components/ui/banner";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { SubmitButton } from "@/components/ui/submit-button";
import { ThemeEffectToggle } from "@/components/ui/theme-effect-toggle";
import { getEmailStatus } from "@/lib/data/auth-flows";
import { listOpenInvites } from "@/lib/data/invites";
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

// Spec 0016 AC-14: no boxes. A group is a quiet heading and its content, set apart by space.
function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-20 flex-col gap-4">
      <h2 className="text-h3 font-sans">{title}</h2>
      {children}
    </section>
  );
}

async function Settings() {
  const viewer = await verifySession();
  const [email, invites] = await Promise.all([getEmailStatus(viewer.id), listOpenInvites(viewer.id)]);

  return (
    <PageContainer width="feed" className="flex flex-col gap-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1">Settings</h1>
        <p className="text-sm text-muted">Signed in as {viewer.username}</p>
      </header>

      <Section title="Appearance">
        <p className="text-muted">
          Switch between dark and light with the sun and moon button at the top
          of every page. Choose how the change looks: Ink spreads across the
          screen, Normal switches at once. Your choice is remembered on this
          device.
        </p>
        <ThemeEffectToggle className="self-start" />
      </Section>

      <InstallCard />

      <Section id="invite" title="Invite someone">
        <p className="text-muted">
          For someone who is not in Moments yet. You make a link and send it by message or email. It works once and
          stops working after 7 days. You become friends once they confirm their email.
        </p>
        <CreateInvite />
        {invites.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-muted">Open links</h3>
            <ul className="divide-y divide-border">
              {invites.map((invite) => (
                <InviteRow
                  key={invite.id}
                  invite={{
                    id: invite.id,
                    createdAt: invite.createdAt.toISOString(),
                    expiresAt: invite.expiresAt.toISOString(),
                  }}
                />
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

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
