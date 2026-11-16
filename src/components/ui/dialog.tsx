"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./button";
import { CloseIcon } from "./icons";

// Only one dialog is open at a time: opening a second one closes the first.
let openDialog: HTMLDialogElement | null = null;

/**
 * A native <dialog> opened with showModal(), so the browser traps focus and Escape closes it.
 * Clicking outside closes it too: padding sits on an inner wrapper, so a click that lands on the
 * dialog element itself is a click on the backdrop. On phones it is a bottom sheet (see globals.css).
 * Focus goes back to whatever opened it. Toasts are hidden behind an open dialog, so use a Banner inside one.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  wide = false,
  returnFocus,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Tablets and desktops get a wider dialog (the photo viewer). Phones are always a full width sheet. */
  wide?: boolean;
  /** Where focus goes on close, when what opened the dialog is gone or hidden (a menu item). Default: the opener. */
  returnFocus?: () => HTMLElement | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      if (openDialog && openDialog !== el) openDialog.close();
      opener.current = document.activeElement;
      el.showModal();
      openDialog = el;
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  useEffect(() => {
    const el = ref.current;
    return () => {
      if (openDialog === el) openDialog = null;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="moments-dialog"
      data-wide={wide || undefined}
      onClose={() => {
        if (openDialog === ref.current) openDialog = null;
        const target = returnFocus?.() ?? opener.current;
        if (target instanceof HTMLElement) target.focus();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet-handle" aria-hidden="true" />
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-h2">
            {title}
          </h2>
          <Button
            variant="ghost"
            iconOnly
            aria-label="Close"
            onClick={onClose}
            className="-mr-2 -mt-1"
          >
            <CloseIcon />
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
