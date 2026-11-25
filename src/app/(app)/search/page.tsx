import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchContent } from "@/components/search/search-content";

export const metadata: Metadata = { title: "Search" };

/**
 * The full page, for a refresh or a direct link. From inside the app, search opens as a sheet instead. The search
 * screen pads itself, so this skips the page container padding.
 */
export default function SearchPage() {
  return (
    <div className="mx-auto -mt-4 w-full max-w-feed md:-mt-8">
      <Suspense fallback={null}>
        <SearchContent />
      </Suspense>
    </div>
  );
}
