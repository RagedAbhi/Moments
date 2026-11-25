"use client";

import { useRouter } from "next/navigation";
import { addTransitionType, startTransition } from "react";
import { ArrowLeftIcon } from "@/components/ui/icons";

/**
 * A back arrow for a Moment page (spec 0018 AC-13). It goes back in history, or to the Hearth when there is none.
 * Design test: the page slides out to the right (the `nav-back` view transition type).
 */
export function BackButton({ fallback = "/" }: { fallback?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label="Back"
      onClick={() => {
        if (window.history.length > 1) {
          startTransition(() => {
            addTransitionType("nav-back");
            router.back();
          });
        } else {
          router.push(fallback, { transitionTypes: ["nav-back"] });
        }
      }}
      className="press -ml-2 inline-flex size-11 items-center justify-center rounded-full text-foreground hover:bg-raised"
    >
      <ArrowLeftIcon className="size-5" />
    </button>
  );
}
