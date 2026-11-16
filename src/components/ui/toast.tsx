"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { AlertIcon, CheckCircleIcon, CloseIcon, InfoIcon } from "./icons";

export type ToastTone = "success" | "danger" | "info";
export type ToastInput = { message: string; tone?: ToastTone; id?: string };
type ToastItemData = {
  key: number;
  id?: string;
  message: string;
  tone: ToastTone;
};

const MAX_TOASTS = 3;
const DURATION = { normal: 5000, danger: 8000 };

const ICONS = {
  success: [CheckCircleIcon, "text-success", "border-success"],
  danger: [AlertIcon, "text-danger", "border-danger"],
  info: [InfoIcon, "text-accent", "border-accent"],
} as const;

type ToastApi = {
  show: (toast: ToastInput) => void;
  dismiss: (key: number) => void;
};
const ToastContext = createContext<ToastApi | null>(null);

export function useToast() {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>");
  return { show: api.show };
}

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: ToastItemData;
  onDismiss: (key: number) => void;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const paused = hover || focus;
  const remaining = useRef(
    toast.tone === "danger" ? DURATION.danger : DURATION.normal,
  );

  // Counts down while shown. Hover or focus pauses it; leaving resumes with the time that was left.
  useEffect(() => {
    if (paused) return;
    const startedAt = Date.now();
    const timer = setTimeout(() => onDismiss(toast.key), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - startedAt;
    };
  }, [paused, onDismiss, toast.key]);

  const [Icon, iconColor, border] = ICONS[toast.tone];
  return (
    <div
      className={cn(
        "toast-item flex items-start gap-3 rounded-md border bg-card py-2 pl-3 pr-1 text-sm text-foreground shadow-elevation-2",
        border,
      )}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
    >
      <Icon className={cn("mt-2.5 size-5 shrink-0", iconColor)} />
      <p className="min-w-0 flex-1 py-2.5">{toast.message}</p>
      <Button
        variant="ghost"
        iconOnly
        aria-label="Dismiss"
        onClick={() => onDismiss(toast.key)}
      >
        <CloseIcon className="size-4" />
      </Button>
    </div>
  );
}

/**
 * Holds the toasts and renders two live regions that are always on the page, so a screen reader is
 * listening before the first toast arrives: a polite one, and an assertive one for errors.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItemData[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback(
    (key: number) => setToasts((all) => all.filter((t) => t.key !== key)),
    [],
  );

  const show = useCallback(({ message, tone = "info", id }: ToastInput) => {
    const key = ++counter.current;
    setToasts((all) => {
      // A toast with an id that is already showing is replaced, not duplicated.
      const rest = id ? all.filter((t) => t.id !== id) : all;
      return [...rest, { key, id, message, tone }].slice(-MAX_TOASTS);
    });
  }, []);

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-region">
        <div role="status" aria-live="polite" className="flex flex-col gap-2">
          {toasts
            .filter((t) => t.tone !== "danger")
            .map((t) => (
              <ToastItem key={t.key} toast={t} onDismiss={dismiss} />
            ))}
        </div>
        <div role="alert" className="flex flex-col gap-2">
          {toasts
            .filter((t) => t.tone === "danger")
            .map((t) => (
              <ToastItem key={t.key} toast={t} onDismiss={dismiss} />
            ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}
