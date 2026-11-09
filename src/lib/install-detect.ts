// Works out what kind of device and browser this is, for the install help (spec 0008, Detection rules).
// These run in the browser after the page loads. The server never guesses, so the first paint has no install help.

/** `ios`: Safari or Chrome on iPhone or iPad. `inapp`: another app's browser on iPhone or iPad. */
export type InstallPlatform = "ios" | "inapp" | "other";

const IN_APP_MARKERS = [
  "FBAN",
  "FBAV",
  "Instagram",
  "Line/",
  "GSA/",
  "Gmail",
  "Twitter",
];

export function detectPlatform(
  userAgent: string,
  platform: string,
  maxTouchPoints: number,
): InstallPlatform {
  // iPadOS reports itself as a Mac, so a Mac with a touch screen is an iPad.
  const ios =
    /iPhone|iPad|iPod/.test(userAgent) ||
    (platform === "MacIntel" && maxTouchPoints > 1);
  if (!ios) return "other";
  return IN_APP_MARKERS.some((marker) => userAgent.includes(marker))
    ? "inapp"
    : "ios";
}

/** True when the page is running as the installed app and not in a browser tab. */
export function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
