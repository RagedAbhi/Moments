import { Suspense } from "react";
import { ItemsPage } from "@/components/admin/items-page";

// Spec 0024 AC-5. The Echoes list.
export default function EchoesListPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={null}>
      <ItemsPage kind="echo" searchParams={searchParams} />
    </Suspense>
  );
}
