import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchContent } from "@/components/search/search-content";
import { PageContainer } from "@/components/shell/page-container";
import { PageMotion } from "@/components/shell/page-motion";

export const metadata: Metadata = { title: "Search" };

/** The full page, for a refresh or a direct link. From inside the app, search opens as a sheet instead. */
export default function SearchPage() {
  return (
    <PageMotion>
      <PageContainer width="feed" className="-mt-4 md:-mt-8">
        <Suspense fallback={null}>
          <SearchContent />
        </Suspense>
      </PageContainer>
    </PageMotion>
  );
}
