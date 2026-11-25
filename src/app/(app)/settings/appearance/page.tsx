import type { Metadata } from "next";
import { Suspense } from "react";
import { AppearanceChoices } from "@/components/settings/appearance";
import { SubPage } from "@/components/settings/sub-page";
import { ThemeEffectToggle } from "@/components/ui/theme-effect-toggle";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Appearance" };

async function Content() {
  await verifySession();
  return (
    <SubPage title="Appearance" intro="A familiar feeling, in any light.">
      <AppearanceChoices />
      <section className="flex flex-col gap-2">
        <h2 className="font-sans text-label font-medium uppercase text-muted">
          When the theme changes
        </h2>
        <p className="text-muted">
          Ink spreads across the screen. Normal switches at once. Your choice is
          remembered on this device.
        </p>
        <ThemeEffectToggle className="self-start" />
      </section>
    </SubPage>
  );
}

export default function AppearancePage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
