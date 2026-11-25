import { TabPager } from "@/components/shell/tab-pager";
import { PageMotion } from "@/components/shell/page-motion";
import { CircleView } from "./circle-view";
import { HearthView } from "./hearth-view";

/**
 * Hearth and Circle are drawn together (spec 0018), so a swipe can show both side by side like Instagram. Each page file
 * (`/` and `/circle`) renders this; the address says which one is showing.
 */
export function TabsPage({
  searchParams,
}: {
  searchParams: Promise<{
    deleted?: string | string[];
    shared?: string | string[];
  }>;
}) {
  return (
    <PageMotion>
      <TabPager
        hearth={<HearthView searchParams={searchParams} />}
        circle={<CircleView />}
      />
    </PageMotion>
  );
}
