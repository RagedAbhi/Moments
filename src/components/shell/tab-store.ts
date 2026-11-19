"use client";

import { useSyncExternalStore } from "react";

/**
 * Which of Hearth (0) and Circle (1) the pager is showing, when that differs from the address Next has reported
 * (the pager changes the address with `replaceState`, and Next's pathname can lag behind the page the person sees).
 * The tab bar and the top bar title read it so they always agree with the page on screen.
 */
let override: number | null = null;
/** The tab a swipe or tap has decided to go to. The bars show it at once, while the page is still sliding. */
let pending: number | null = null;
const listeners = new Set<() => void>();

export function setTabOverride(value: number | null) {
  if (override === value) return;
  override = value;
  listeners.forEach((listener) => listener());
}

export function setTabPending(value: number | null) {
  if (pending === value) return;
  pending = value;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function normal(path: string): string {
  return path.replace(/\/$/, "") || "/";
}

export function tabIndex(path: string): number {
  return normal(path) === "/circle" ? 1 : 0;
}

/** The address, with Hearth or Circle swapped in when the pager is showing the other one. */
export function useTabPath(pathname: string | null): string | null {
  const settled = useSyncExternalStore(
    subscribe,
    () => override,
    () => null,
  );
  const coming = useSyncExternalStore(
    subscribe,
    () => pending,
    () => null,
  );
  const current = coming ?? settled;
  if (current === null || pathname === null) return pathname;
  const p = normal(pathname);
  if (p !== "/" && p !== "/circle") return pathname;
  return current === 1 ? "/circle" : "/";
}

/** The tab showing now: the pager's own choice, else the one the address names. */
export function useTabIndex(pathname: string): number {
  const current = useSyncExternalStore(
    subscribe,
    () => override,
    () => null,
  );
  return current ?? tabIndex(pathname);
}
