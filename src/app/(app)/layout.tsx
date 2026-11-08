import { AppShell } from "@/components/shell/app-shell";

// Signed in pages live in this route group (the folder name is not part of the URL).
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
