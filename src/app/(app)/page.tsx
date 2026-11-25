import type { Metadata } from "next";
import { TabsPage } from "./_tabs/tabs-page";

export const metadata: Metadata = { title: "Album" };

export default function HearthPage(props: PageProps<"/">) {
  return <TabsPage searchParams={props.searchParams} />;
}
