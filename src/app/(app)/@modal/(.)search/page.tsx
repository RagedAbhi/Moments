import { Suspense } from "react";
import { SearchContent } from "@/components/search/search-content";
import { Sheet } from "@/components/shell/sheet";

// Design test (album look): search opened from the top bar slides up over the whole screen.
export default function SearchSheet() {
  return (
    <Sheet label="Search" full>
      <Suspense fallback={null}>
        <SearchContent />
      </Suspense>
    </Sheet>
  );
}
