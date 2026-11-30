import Link from "next/link";
import type { ReactNode } from "react";
import { adminSignOutAction } from "@/app/actions/admin";
import { PageContainer } from "@/components/shell/page-container";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

// Spec 0024 AC-15. The frame every signed in admin page shares: a small nav that wraps on a phone, then the page.
const LINKS = [
  { key: "home", href: "/admin", label: "Home" },
  { key: "people", href: "/admin/people", label: "People" },
  { key: "moments", href: "/admin/moments", label: "Moments" },
  { key: "echoes", href: "/admin/echoes", label: "Echoes" },
  { key: "requests", href: "/admin/requests", label: "Requests" },
  { key: "purge", href: "/admin/purge", label: "Purge" },
  { key: "audit", href: "/admin/audit", label: "Audit log" },
] as const;

export type AdminSection = (typeof LINKS)[number]["key"];

export function AdminShell({
  current,
  width = "wide",
  children,
}: {
  current: AdminSection;
  width?: "narrow" | "feed" | "wide";
  children: ReactNode;
}) {
  return (
    <>
      <header className="border-b border-border bg-card">
        <PageContainer
          width="wide"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2"
        >
          <nav aria-label="Admin" className="flex flex-wrap items-center gap-1">
            {LINKS.map((link) => (
              <Link
                key={link.key}
                href={link.href}
                aria-current={link.key === current ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-control px-3 text-sm font-medium hover:bg-raised",
                  link.key === current
                    ? "bg-accent-soft text-accent"
                    : "text-foreground",
                )}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <form action={adminSignOutAction} className="ml-auto">
            <Button type="submit" variant="ghost">
              Sign out
            </Button>
          </form>
        </PageContainer>
      </header>
      <PageContainer width={width} className="flex flex-col gap-6 py-6">
        {children}
      </PageContainer>
    </>
  );
}
