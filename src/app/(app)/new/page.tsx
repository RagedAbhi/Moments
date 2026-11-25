import type { Metadata } from "next";
import { Suspense } from "react";
import {
  ComposerSkeleton,
  NewMomentContent,
} from "@/components/moments/new-moment-content";
import { HideChrome } from "@/components/shell/hide-chrome";
import { PageContainer } from "@/components/shell/page-container";
import { PageMotion } from "@/components/shell/page-motion";

export const metadata: Metadata = { title: "New Moment" };

/** The full page, for a refresh or a direct link. Opened from inside the app, the same composer shows as a sheet. */
export default function NewMomentPage() {
  return (
    <PageMotion>
      <Suspense
        fallback={
          <PageContainer width="wide">
            <HideChrome />
            <ComposerSkeleton />
          </PageContainer>
        }
      >
        <PageContainer width="wide" className="flex flex-col gap-6">
          <NewMomentContent />
        </PageContainer>
      </Suspense>
    </PageMotion>
  );
}
