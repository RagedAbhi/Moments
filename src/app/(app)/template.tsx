import type { ReactNode } from "react";

/** Each page fades in when you move between pages, so nothing switches with a hard cut (opacity only, so it never disturbs sticky bars). */
export default function AppTemplate({ children }: { children: ReactNode }) {
  return <div className="page-in">{children}</div>;
}
