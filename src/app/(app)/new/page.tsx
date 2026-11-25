import { PageLoader } from "@/components/ui/page-loader";
import type { Metadata } from "next";
import { Suspense } from "react";
import { NewMomentContent } from "@/components/moments/new-moment-content";
import { HideChrome } from "@/components/shell/hide-chrome";
import { PageContainer } from "@/components/shell/page-container";

export const metadata: Metadata = { title: "New Moment" };

/** The full page, for a refresh or a direct link. Opened from inside the app, the same composer shows as a sheet. */
export default function NewMomentPage() {
  return (
    <Suspense
      fallback={
        <>
          <HideChrome />
          <PageLoader />
        </>
      }
    >
      <PageContainer width="wide" className="flex flex-col gap-6">
        <NewMomentContent />
      </PageContainer>
    </Suspense>
  );
}
