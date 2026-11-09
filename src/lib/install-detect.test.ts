import { describe, expect, it } from "vitest";
import { detectPlatform } from "./install-detect";

// Spec 0008, Detection rules (AC-5, AC-6).

const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const CHROME_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1";
const INSTAGRAM_IPHONE = `${SAFARI_IPHONE} Instagram 350.0`;
const CHROME_DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const SAFARI_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

describe("detectPlatform", () => {
  it("treats Safari and Chrome on iPhone the same", () => {
    expect(detectPlatform(SAFARI_IPHONE, "iPhone", 5)).toBe("ios");
    expect(detectPlatform(CHROME_IPHONE, "iPhone", 5)).toBe("ios");
  });

  it("spots another app's browser on iPhone", () => {
    expect(detectPlatform(INSTAGRAM_IPHONE, "iPhone", 5)).toBe("inapp");
  });

  it("treats an iPad that reports itself as a Mac as an iPad", () => {
    expect(detectPlatform(SAFARI_MAC, "MacIntel", 5)).toBe("ios");
  });

  it("leaves a real Mac and other computers alone", () => {
    expect(detectPlatform(SAFARI_MAC, "MacIntel", 0)).toBe("other");
    expect(detectPlatform(CHROME_DESKTOP, "Win32", 0)).toBe("other");
  });
});
