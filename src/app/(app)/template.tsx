import type { ReactNode } from "react";
import { PageMotion } from "@/components/shell/page-motion";

// Design test (album look): one page change animation for every signed in page. A template is made again on each
// navigation, so the page leaving and the page arriving can both animate (see PageMotion for the directions).
export default function AppTemplate({ children }: { children: ReactNode }) {
  return <PageMotion>{children}</PageMotion>;
}
