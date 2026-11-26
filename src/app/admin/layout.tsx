import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

// Spec 0022. Metadata only. It does not check the database, so every admin page can stream normally; each page and
// Server Action calls `findAdminSession` or `verifyAdmin` itself.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
