"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  detectPlatform,
  isStandalone,
  type InstallPlatform,
} from "@/lib/install-detect";

// Shares what the install help needs (spec 0008). It lives in the root layout, not the signed in one,
// because browsers fire `beforeinstallprompt` early, often on the sign in page, and a later client side
// move to the Hearth would otherwise never see it.

/** The non standard event Chrome and Edge fire when the app can be installed. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallState = {
  /** False on the server and during hydration. Nothing install related shows until it is true. */
  ready: boolean;
  /** Running as the installed app, not in a browser tab. */
  standalone: boolean;
  platform: InstallPlatform;
  /** The browser has an install prompt waiting that `prompt()` can open. */
  canPrompt: boolean;
  /** The person accepted the prompt, or the browser reported the app installed. */
  installed: boolean;
  prompt: () => Promise<void>;
};

const NOT_READY: InstallState = {
  ready: false,
  standalone: false,
  platform: "other",
  canPrompt: false,
  installed: false,
  prompt: async () => {},
};

/** Exported so tests can supply a fake state. Screens read it with `useInstall`. */
export const InstallContext = createContext<InstallState>(NOT_READY);

export function useInstall(): InstallState {
  return useContext(InstallContext);
}

type Env = { standalone: boolean; platform: InstallPlatform };
let cachedEnv: Env | null = null;

/** Read once in the browser and kept, so the snapshot is stable between renders. */
function getEnv(): Env {
  cachedEnv ??= {
    standalone: isStandalone(),
    platform: detectPlatform(
      navigator.userAgent,
      navigator.platform,
      navigator.maxTouchPoints,
    ),
  };
  return cachedEnv;
}

const subscribeNothing = () => () => {};

export function InstallProvider({ children }: { children: ReactNode }) {
  // `null` on the server and while hydrating, then the real device facts.
  const env = useSyncExternalStore<Env | null>(
    subscribeNothing,
    getEnv,
    () => null,
  );
  const [promptEvent, setPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setPromptEvent(null);
      setInstalled(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const prompt = useCallback(async () => {
    if (!promptEvent) return;
    // The browser lets each stored event be used once, whatever the answer.
    setPromptEvent(null);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
    } catch {
      // The prompt was refused or closed; the card falls back to the browser menu line.
    }
  }, [promptEvent]);

  const value = useMemo<InstallState>(
    () =>
      env
        ? {
            ready: true,
            standalone: env.standalone,
            platform: env.platform,
            canPrompt: promptEvent !== null,
            installed,
            prompt,
          }
        : NOT_READY,
    [env, promptEvent, installed, prompt],
  );

  return (
    <InstallContext.Provider value={value}>{children}</InstallContext.Provider>
  );
}
