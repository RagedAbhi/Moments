import type { Metadata } from "next";
import { TabsPage } from "../_tabs/tabs-page";

export const metadata: Metadata = { title: "Circle" };

export default function CirclePage() {
  return <TabsPage searchParams={Promise.resolve({})} />;
}
