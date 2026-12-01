import { PageLoader } from "@/components/ui/page-loader";
import { Suspense } from "react";
import { NewMomentContent } from "@/components/moments/new-moment-content";
import { Sheet } from "@/components/shell/sheet";

// Design test (album look): New Moment opened from inside the app rises as a sheet over the page you were on.
export default function NewMomentSheet() {
  return (
    <Sheet label="New Moment">
      <div className="flex min-h-full flex-col px-4 md:px-6">
        <Suspense
          fallback={<PageLoader className="min-h-[50vh]" />}
        >
          <NewMomentContent />
        </Suspense>
      </div>
    </Sheet>
  );
}
