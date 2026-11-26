import { Suspense } from "react";
import { ItemsPage } from "@/components/admin/items-page";

// Spec 0024 AC-4. The Moments list.
export default function MomentsListPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={null}>
      <ItemsPage kind="moment" searchParams={searchParams} />
    </Suspense>
  );
}
