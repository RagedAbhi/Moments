"use client";

import { useRef, useState } from "react";
import { DeleteMomentDialog } from "@/components/moments/delete-moment";
import {
  DropdownButton,
  DropdownLink,
  DropdownMenu,
} from "@/components/ui/dropdown-menu";
import { MoreIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { MESSAGES } from "@/lib/messages";

/** The old way to copy, for a browser with no clipboard API (for example a plain http page). */
function legacyCopy(text: string): boolean {
  try {
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Spec 0013 AC-6. The three dots on a feed post: Copy link, and Edit/Delete Moment for the author.
 * Delete opens the same confirm dialog as the Moment page; focus goes back to the three dots when it closes.
 */
export function PostMenu({
  id,
  title,
  href,
  isAuthor,
  onEdit,
}: {
  id: string;
  title: string;
  href: string;
  isAuthor: boolean;
  onEdit?: () => void;
}) {
  const { show } = useToast();
  const wrap = useRef<HTMLSpanElement>(null);
  const [deleting, setDeleting] = useState(false);

  async function copy() {
    const url = `${window.location.origin}${href}`;
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      ok = legacyCopy(url);
    }
    show(
      ok
        ? { message: MESSAGES.linkCopied, tone: "success", id: "link-copy" }
        : { message: MESSAGES.linkCopyFailed, tone: "danger", id: "link-copy" },
    );
  }

  return (
    <span ref={wrap} className="shrink-0">
      <DropdownMenu
        label={`More options for ${title}`}
        fallbackHref={href}
        triggerClassName="press inline-flex size-11 items-center justify-center rounded-full text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        trigger={<MoreIcon />}
      >
        <DropdownButton onClick={() => void copy()}>Copy link</DropdownButton>
        {isAuthor ? (
          <>
            <DropdownLink
              href={`${href}/edit`}
              transitionTypes={["nav-forward"]}
              onClick={onEdit}
            >
              Edit Moment
            </DropdownLink>
            <DropdownButton tone="danger" onClick={() => setDeleting(true)}>
              Delete Moment
            </DropdownButton>
          </>
        ) : null}
      </DropdownMenu>
      {isAuthor ? (
        <DeleteMomentDialog
          id={id}
          title={title}
          open={deleting}
          onClose={() => setDeleting(false)}
          returnFocus={() =>
            wrap.current?.querySelector<HTMLElement>(
              "button[aria-haspopup='menu']",
            ) ?? null
          }
        />
      ) : null}
    </span>
  );
}
