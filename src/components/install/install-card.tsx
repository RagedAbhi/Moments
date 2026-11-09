"use client";

import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useInstall } from "./install-provider";

/**
 * Settings card that tells this person how to install Moments on this device (spec 0008 AC-5).
 * Which help shows is worked out in the browser after load, so the server markup holds only the intro.
 */
export function InstallCard() {
  const { ready, standalone, installed, platform, canPrompt, prompt } =
    useInstall();

  let body = null;
  if (ready) {
    if (standalone || installed) {
      body = (
        <Banner tone="success">Moments is installed on this device.</Banner>
      );
    } else if (platform === "inapp") {
      body = <Banner tone="info">Open Moments in Safari to install it.</Banner>;
    } else if (platform === "ios") {
      body = (
        <>
          <ol className="flex list-decimal flex-col gap-1 pl-5">
            <li>Tap the Share button.</li>
            <li>Scroll down and tap Add to Home Screen.</li>
            <li>Tap Add.</li>
          </ol>
          <p className="text-sm text-muted">
            The installed app signs in on its own, so you sign in once more
            there.
          </p>
        </>
      );
    } else if (canPrompt) {
      body = (
        <Button onClick={() => void prompt()} className="self-start">
          Install Moments
        </Button>
      );
    } else {
      body = (
        <p className="text-muted">
          Use your browser&rsquo;s menu to install Moments or add it to your
          home screen.
        </p>
      );
    }
  }

  return (
    <Card id="install" className="flex scroll-mt-20 flex-col gap-4">
      <h2 className="text-h3 font-sans">Install Moments</h2>
      <p className="text-muted">
        Add Moments to your home screen so it opens like an app, full screen and
        one tap away.
      </p>
      {body}
    </Card>
  );
}
