import { describe, expect, it } from "vitest";
import { safeNextPath } from "./next-path";

describe("safeNextPath (spec 0003 AC-3)", () => {
  it("keeps a path inside the site, with its query", () => {
    expect(safeNextPath("/settings")).toBe("/settings");
    expect(safeNextPath("/moments/abc?x=1#top")).toBe("/moments/abc?x=1#top");
  });

  it("falls back to the Hearth for anything that could leave the site", () => {
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "evil.example",
      "",
      "/ok\nLocation: x",
      "/ok\u0000",
    ]) {
      expect(safeNextPath(bad)).toBe("/");
    }
  });

  it("falls back for non strings and oversized values", () => {
    expect(safeNextPath(undefined)).toBe("/");
    expect(safeNextPath(["/a"])).toBe("/");
    expect(safeNextPath(`/${"a".repeat(2001)}`)).toBe("/");
  });

  it("never sends someone back to an auth page, so there is no redirect loop", () => {
    for (const path of ["/sign-in", "/sign-up?x=1", "/forgot-password", "/reset/abc", "/verify-email/abc"]) {
      expect(safeNextPath(path)).toBe("/");
    }
    expect(safeNextPath("/sign-in-help")).toBe("/sign-in-help");
  });
});
