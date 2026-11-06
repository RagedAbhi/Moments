import type { ReactNode } from "react";

/** The frame shared by the public auth pages: brand, a heading, and a card. */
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
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <p className="text-sm font-semibold uppercase tracking-widest text-accent">Moments</p>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {intro ? <div className="text-muted">{intro}</div> : null}
      </div>
      <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">{children}</div>
      {footer ? <div className="flex flex-col gap-2 text-sm text-muted">{footer}</div> : null}
    </main>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="font-medium text-accent underline underline-offset-4">
      {children}
    </a>
  );
}
