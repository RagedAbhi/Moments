"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Banner } from "@/components/ui/banner";
import { Button, buttonClass } from "@/components/ui/button";
import {
  readDismissed,
  subscribeDismissed,
  writeDismissed,
  type DismissedState,
} from "@/lib/install-dismissed";
import { useInstall } from "./install-provider";

/**
 * A dismissible nudge on the Hearth (spec 0008 AC-6). It shows only in a browser tab, on an iPhone or iPad or
 * where the browser offers an install prompt, and until "Not now" is pressed on this device. It is never part
 * of the server markup, and blocked browser storage keeps it hidden.
 */
export function InstallBanner() {
  const { ready, standalone, installed, platform, canPrompt, prompt } =
    useInstall();
  const dismissed = useSyncExternalStore<DismissedState>(
    subscribeDismissed,
    readDismissed,
    () => "blocked",
  );
  // Covers a write that failed after a successful read, so the button still hides the banner this visit.
  const [hiddenNow, setHiddenNow] = useState(false);

  const show =
    ready &&
    !standalone &&
    !installed &&
    !hiddenNow &&
    dismissed === "no" &&
    (platform !== "other" || canPrompt);
  if (!show) return null;

  return (
    <Banner
      tone="info"
      action={
        <div className="flex flex-wrap items-center justify-end gap-1">
          {canPrompt ? (
            <Button onClick={() => void prompt()}>Install</Button>
          ) : (
            <Link href="/settings/install" className={buttonClass("secondary")}>
              How to install
            </Link>
          )}
          <Button
            variant="ghost"
            onClick={() => {
              setHiddenNow(true);
              writeDismissed();
            }}
          >
            Not now
          </Button>
        </div>
      }
      className="flex-wrap"
    >
      <p className="font-medium">Add Moments to your home screen</p>
      <p className="text-muted">It opens like an app, one tap away.</p>
    </Banner>
  );
}
