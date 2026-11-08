import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Wordmark } from "@/components/ui/wordmark";
import { Card } from "@/components/ui/card";
import { PageContainer } from "./page-container";

/** The frame shared by the public pages (sign in, sign up, recovery): brand, a heading, a card, a footer. */
export function AuthShell({
  title,
  intro,
  children,
  footer,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-1 flex-col justify-center pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <PageContainer width="narrow" className="flex flex-col gap-6">
        <Wordmark className="text-3xl" />
        <div className="flex flex-col gap-2">
          <h1 className="text-h1">{title}</h1>
          {intro ? <div className="text-muted">{intro}</div> : null}
        </div>
        <Card>{children}</Card>
        {footer ? (
          <div className="flex flex-col gap-1 text-sm text-muted">{footer}</div>
        ) : null}
        <div className="flex items-center justify-between gap-3 border-t border-border pt-4 text-sm text-muted">
          <span>Theme</span>
          <ThemeToggle compact />
        </div>
      </PageContainer>
    </main>
  );
}
