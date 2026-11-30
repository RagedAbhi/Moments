"use client";

// A page change can start while the tab is hidden (the phone app was switched away, the window lost focus). The browser then
// refuses the view transition and reports "InvalidStateError: Transition was aborted because of invalid state. Document hidden",
// which React shows as a recoverable error. When the document is hidden there is nothing to see, so the page change just runs
// without the animation. A visible document goes to the browser untouched.

type StartViewTransition = (arg?: unknown) => ViewTransition;

let installed = false;

function install() {
  if (installed || typeof document === "undefined") return;
  const original = (document as Document & { startViewTransition?: StartViewTransition }).startViewTransition;
  if (typeof original !== "function") return;
  installed = true;

  (document as Document & { startViewTransition: StartViewTransition }).startViewTransition = function (
    this: Document,
    arg?: unknown,
  ) {
    if (document.visibilityState !== "hidden") return original.call(document, arg as never);

    const update =
      typeof arg === "function"
        ? (arg as () => unknown)
        : ((arg as { update?: () => unknown } | undefined)?.update ?? (() => undefined));
    const types = new Set<string>(((arg as { types?: string[] } | undefined)?.types ?? []) as string[]);
    const updateCallbackDone = (async () => update())();
    // Same answer as a transition that was skipped: ready is refused with an AbortError, which callers expect.
    const ready = Promise.reject(new DOMException("Transition was skipped", "AbortError"));
    ready.catch(() => undefined);
    return {
      ready,
      finished: updateCallbackDone.then(() => undefined),
      updateCallbackDone,
      skipTransition: () => undefined,
      types,
    } as unknown as ViewTransition;
  } as StartViewTransition;
}

install();

/** Renders nothing. Mounted once in the root layout so the guard is in place before the first page change. */
export function ViewTransitionGuard() {
  install();
  return null;
}
