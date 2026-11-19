import type { ReactNode } from "react";
import { PageContainer } from "@/components/shell/page-container";

/** A Settings sub page (spec 0018 AC-17): the title as the one h1 (the top bar shows it and the back arrow), then the page. */
export function SubPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <PageContainer width="feed" className="flex flex-col gap-6">
      <h1 className="sr-only">{title}</h1>
      {intro ? <p className="text-muted">{intro}</p> : null}
      {children}
    </PageContainer>
  );
}
