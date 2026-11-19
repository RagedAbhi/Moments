import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/shell/page-container";
import { buttonClass } from "@/components/ui/button";
import { CameraIcon } from "@/components/ui/icons";
import { TextLink } from "@/components/ui/text-link";

export const metadata: Metadata = { title: "Welcome" };

// Public page. It shows no user data. The sky is a sunset gradient built from tokens only (no image):
// orange at the top, a lighter horizon, and a soft sun glow low in the page.
export default function WelcomePage() {
  return (
    <main className="relative flex min-h-dvh flex-1 flex-col overflow-x-clip bg-[linear-gradient(to_bottom,var(--sunset-top),var(--sunset-mid)_55%,var(--sunset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-[48%] mx-auto h-80 w-full max-w-md rounded-full bg-sunset-glow opacity-40 blur-3xl"
      />
      <PageContainer width="narrow" className="relative flex flex-1 flex-col">
        <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center text-foreground">
          <CameraIcon className="size-14" />
          <h1 className="text-5xl font-semibold tracking-tight">Moments.</h1>
          <p className="text-sm tracking-wide">Capture · Relive · Share</p>
        </div>
        <div className="flex flex-col items-center gap-1">
          <Link href="/sign-up" className={buttonClass("primary", false, "w-full")}>
            Get Started
          </Link>
          <p className="text-sm text-foreground">
            Already have an account?{" "}
            <TextLink href="/sign-in" standalone className="text-foreground hover:text-foreground">
              Sign in
            </TextLink>
          </p>
        </div>
      </PageContainer>
    </main>
  );
}
