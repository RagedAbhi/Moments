"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "./button";
import { Field } from "./field";

// Whether the browser can open the phone share sheet. False on the server and during the first
// render, so the Share button appears after load without moving anything.
const subscribe = () => () => {};
const canShare = () =>
  typeof navigator !== "undefined" && typeof navigator.share === "function";
function useCanShare() {
  return useSyncExternalStore(subscribe, canShare, () => false);
}

/**
 * A link that is shown once, with a read only box, a Copy button and, where the browser offers it,
 * a Share button. Used for a friend's reset link and for a Circle invite. The link lives only in the
 * props of this component, so a refresh loses it by design.
 */
export function OneTimeLink({
  name,
  label,
  link,
  intro,
  footnote = "This link is shown only once.",
  shareTitle,
  onDismiss,
}: {
  /** Makes the field id unique on the page. */
  name: string;
  label: string;
  link: string;
  intro: ReactNode;
  footnote?: ReactNode;
  /** Turns on the Share button, with this as the share title. */
  shareTitle?: string;
  onDismiss?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const shareable = useCanShare();

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <p className="text-sm">{intro}</p>
      <Field
        label={label}
        name={name}
        readOnly
        value={link}
        onFocus={(e) => e.currentTarget.select()}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="quiet"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </Button>
        {shareTitle && shareable ? (
          <Button
            variant="quiet"
            onClick={async () => {
              try {
                await navigator.share({ title: shareTitle, text: link });
              } catch {
                // The person closed the share sheet. Nothing to do.
              }
            }}
          >
            Share
          </Button>
        ) : null}
        {onDismiss ? (
          <Button variant="ghost" onClick={onDismiss}>
            Done
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted" aria-live="polite">
        {copied ? "Link copied. " : ""}
        {footnote}
      </p>
    </div>
  );
}
