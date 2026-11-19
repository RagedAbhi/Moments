"use client";

import { useRouter } from "next/navigation";
import { ArrowLeftIcon } from "@/components/ui/icons";

/** A back arrow for a Moment page (spec 0018 AC-13). It goes back in history, or to the Hearth when there is none. */
export function BackButton({ fallback = "/" }: { fallback?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label="Back"
      onClick={() =>
        window.history.length > 1 ? router.back() : router.push(fallback)
      }
      className="press -ml-2 inline-flex size-11 items-center justify-center rounded-full text-foreground hover:bg-raised"
    >
      <ArrowLeftIcon className="size-5" />
    </button>
  );
}
