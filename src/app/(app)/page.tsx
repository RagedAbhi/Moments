import { Suspense } from "react";
import { ResetNotice } from "@/components/auth/reset-notice";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { TextLink } from "@/components/ui/text-link";
import { verifySession } from "@/lib/session";

// A stub Hearth (spec 0003, build task 5): it shows who is signed in and the password reset notice.
// The Hearth feature (scope 6) replaces the body of this page.

export default function HearthPage() {
  return (
    <Suspense
      fallback={
        <PageContainer width="feed">
          <Skeleton className="flex flex-col gap-4">
            <SkeletonBlock className="h-9 w-2/3" />
            <SkeletonBlock className="h-24 w-full" />
          </Skeleton>
        </PageContainer>
      }
    >
      <Hearth />
    </Suspense>
  );
}

async function Hearth() {
  const viewer = await verifySession();
  return (
    <PageContainer width="feed" className="flex flex-col gap-6">
      <ResetNotice userId={viewer.id} />
      <h1 className="text-display">Welcome, {viewer.displayName}</h1>
      <EmptyState
        title="The Hearth is empty"
        action={
          <TextLink href="/settings" standalone>
            Add an email in settings
          </TextLink>
        }
      >
        Add friends to start sharing Moments. An email on your account means you
        can always reset a lost password yourself.
      </EmptyState>
    </PageContainer>
  );
}
