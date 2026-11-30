"use client";

import Link from "next/link";
import { useState } from "react";
import { Banner } from "@/components/ui/banner";
import { Button, buttonClass } from "@/components/ui/button";

/**
 * Spec 0027 AC-13. A nudge on Home for people who signed up before full names existed. The page only renders it when
 * the person has no full name, so it goes away for good once one is saved. "Not now" hides it for this visit only,
 * and it comes back the next time the app is opened.
 */
export function FullNameBanner() {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <Banner
      tone="info"
      className="flex-wrap"
      action={
        <div className="flex flex-wrap items-center justify-end gap-1">
          <Link href="/settings/profile" className={buttonClass("secondary")}>
            Add full name
          </Link>
          <Button variant="ghost" onClick={() => setHidden(true)}>
            Not now
          </Button>
        </div>
      }
    >
      <p className="font-medium">Add your full name</p>
      <p className="text-muted">Friends can then find you by any part of your name. It is never shown to others.</p>
    </Banner>
  );
}
