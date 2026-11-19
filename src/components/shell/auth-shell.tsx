import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { ArrowLeftIcon, CameraIcon } from "@/components/ui/icons";
import { PageContainer } from "./page-container";

/**
 * The frame shared by the public pages (spec 0018 AC-9): a back arrow, the camera mark over "Moments.", a centered
 * headline and helper line, the form, and a footer line at the bottom. A panel marked `data-auth-panel` (Verify your
 * email) replaces the brand and headline with its own, so the page never shows two headings.
 * Spacing is an 8 point rhythm: 32 between blocks, 16 between fields, 24 side margins.
 */
export function AuthShell({
  title,
  intro,
  children,
  footer,
  back = "/welcome",
  note,
}: {
  title: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Where the back arrow goes. */
  back?: string;
  /** The quiet reassurance panel under the form: an icon and a short line. */
  note?: { icon: ReactNode; text: ReactNode };
}) {
  return (
    <main className="group/auth flex min-h-dvh flex-1 flex-col pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <PageContainer width="narrow" className="flex flex-1 flex-col gap-8">
        <div>
          <Link
            href={back}
            aria-label="Back"
            className="press -ml-2 inline-flex size-11 items-center justify-center rounded-full text-foreground hover:bg-raised"
          >
            <ArrowLeftIcon className="size-5" />
          </Link>
        </div>
        <div className="flex flex-1 flex-col gap-8 px-2">
          <header className="flex flex-col items-center gap-6 text-center group-has-[[data-auth-panel]]/auth:hidden">
            <div className="flex flex-col items-center gap-2">
              <CameraIcon className="size-11 text-accent" />
              <span className="font-serif text-2xl font-semibold tracking-tight">Moments.</span>
            </div>
            <div className="flex flex-col gap-2">
              <h1 className="text-h1">{title}</h1>
              {intro ? <div className="text-muted">{intro}</div> : null}
            </div>
          </header>
          {children}
          {note ? (
            <div className="flex items-start gap-3 rounded-control bg-raised p-4 text-sm text-muted">
              <span className="mt-0.5 shrink-0" aria-hidden>
                {note.icon}
              </span>
              <p>{note.text}</p>
            </div>
          ) : null}
          <div className="mt-auto flex flex-col items-center gap-4 text-center text-sm text-muted">
            {footer ? <div className="flex flex-col items-center gap-1">{footer}</div> : null}
            <ThemeToggle compact />
          </div>
        </div>
      </PageContainer>
    </main>
  );
}
