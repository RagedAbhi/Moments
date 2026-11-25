import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { signOut } from "@/app/actions/auth";
import { PageContainer } from "@/components/shell/page-container";
import { AppearanceLine } from "@/components/settings/appearance";
import {
  ChevronRightIcon,
  LinkIcon,
  LockIcon,
  LogoutIcon,
  MailIcon,
  PhoneIcon,
  PlusIcon,
  SunIcon,
} from "@/components/ui/icons";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { SubmitButton } from "@/components/ui/submit-button";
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

function Row({
  href,
  icon,
  title,
  line,
  mark,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  line: ReactNode;
  mark?: string;
}) {
  return (
    <li>
      <Link
        href={href}
        transitionTypes={["nav-forward"]}
        className="press flex min-h-14 items-center gap-3 py-2 transition-colors hover:text-accent"
      >
        <span
          aria-hidden
          className="inline-flex size-9 shrink-0 items-center justify-center text-muted"
        >
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{title}</span>
          <span className="block truncate text-xs text-muted">{line}</span>
        </span>
        {mark ? (
          <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-label font-medium uppercase text-accent">
            {mark}
          </span>
        ) : null}
        <ChevronRightIcon className="size-5 shrink-0 text-muted" />
      </Link>
    </li>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-label font-medium uppercase text-muted">{title}</h2>
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {children}
      </ul>
    </section>
  );
}

// Spec 0018 AC-17: a short list; each row opens its own page. Only getEmailStatus is read here.
async function Settings() {
  const viewer = await verifySession();
  const email = await getEmailStatus(viewer.id);
  const icon = "size-5";

  return (
    <PageContainer width="feed" className="flex flex-col gap-6">
      <h1 className="sr-only">Settings</h1>

      <Group title="Your space">
        <Row
          href="/settings/appearance"
          icon={<SunIcon className={icon} />}
          title="Appearance"
          line={<AppearanceLine />}
        />
        <Row
          href="/settings/devices"
          icon={<PhoneIcon className={icon} />}
          title="Devices"
          line="Sign out other devices"
        />
        <Row
          href="/settings/install"
          icon={<PlusIcon className={icon} />}
          title="Install Moments"
          line="A home for your memories"
        />
      </Group>

      <Group title="Your account">
        <Row
          href="/settings/email"
          icon={<MailIcon className={icon} />}
          title="Email address"
          line={email.email ?? "Not added"}
          mark={email.email && !email.verified ? "Not verified" : undefined}
        />
        <Row
          href="/settings/password"
          icon={<LockIcon className={icon} />}
          title="Change password"
          line="Keep your account secure"
        />
        <Row
          href="/settings/invite"
          icon={<LinkIcon className={icon} />}
          title="Invite someone"
          line="Make a one time link"
        />
      </Group>

      <form action={signOut} className="flex justify-center">
        <SubmitButton variant="quiet" busyLabel="Signing out…">
          <LogoutIcon className="size-4" />
          Sign out
        </SubmitButton>
      </form>
    </PageContainer>
  );
}
