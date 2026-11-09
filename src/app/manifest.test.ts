import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_COLOR } from "@/lib/app-info";
import { THEME_COLORS } from "@/lib/theme";
import manifest from "./manifest";

// Spec 0008 AC-1, AC-2, AC-8.

const root = process.cwd();
const m = manifest();

describe("web manifest (AC-1)", () => {
  it("names the app and opens it full screen at the Hearth", () => {
    expect(m.name).toBe("Moments");
    expect(m.short_name).toBe("Moments");
    expect(m.description).toBeTruthy();
    expect(m.id).toBe("/");
    expect(m.start_url).toBe("/");
    expect(m.scope).toBe("/");
    expect(m.display).toBe("standalone");
    expect(m.orientation).toBeUndefined();
  });

  it("uses the dark theme background for the splash and title bar", () => {
    expect(m.background_color).toBe(THEME_COLORS.dark);
    expect(m.theme_color).toBe(THEME_COLORS.dark);
    expect(APP_COLOR).toBe(THEME_COLORS.dark);
  });

  it("lists 192 and 512 icons plus a maskable 512 icon", () => {
    const icons = m.icons ?? [];
    const find = (sizes: string, purpose: string) =>
      icons.find((i) => i.sizes === sizes && i.purpose === purpose);
    expect(find("192x192", "any")).toBeTruthy();
    expect(find("512x512", "any")).toBeTruthy();
    expect(find("512x512", "maskable")).toBeTruthy();
  });

  it("has one New Moment shortcut that opens /new", () => {
    expect(m.shortcuts).toHaveLength(1);
    expect(m.shortcuts?.[0]).toMatchObject({ name: "New Moment", url: "/new" });
  });
});

describe("icon files (AC-2)", () => {
  it("exists on disk for every icon the manifest lists", () => {
    const listed = [
      ...(m.icons ?? []),
      ...(m.shortcuts ?? []).flatMap((s) => s.icons ?? []),
    ];
    for (const icon of listed) {
      expect(existsSync(path.join(root, "public", icon.src)), icon.src).toBe(
        true,
      );
    }
  });

  it("has the svg icon, the 180 pixel apple icon and the favicon", () => {
    for (const file of ["icon.svg", "apple-icon.png", "favicon.ico"]) {
      expect(existsSync(path.join(root, "src/app", file)), file).toBe(true);
    }
  });

  it("makes the png icons the sizes they claim", () => {
    // A PNG stores its width and height as two big endian numbers at byte 16 and 20.
    const size = (file: string) => {
      const buf = readFileSync(path.join(root, file));
      return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
    };
    expect(size("src/app/apple-icon.png")).toEqual([180, 180]);
    expect(size("public/icons/icon-192.png")).toEqual([192, 192]);
    expect(size("public/icons/icon-512.png")).toEqual([512, 512]);
    expect(size("public/icons/icon-maskable-512.png")).toEqual([512, 512]);
  });
});

// AC-8: the proxy must leave these paths alone so a signed out phone still gets the name and icon at install time.
describe("proxy matcher leaves install files open (AC-8)", () => {
  const source = readFileSync(path.join(root, "src/proxy.ts"), "utf8");
  const literal = source.match(/matcher:\s*\[\s*"((?:[^"\\]|\\.)*)"/);
  // The matcher is a JavaScript string literal, so read it the way the language does.
  const pattern = literal ? (JSON.parse(`"${literal[1]}"`) as string) : "";
  const guarded = (p: string) => new RegExp(`^${pattern}$`).test(p);

  it("found the matcher", () => {
    expect(pattern).not.toBe("");
  });

  it("does not guard the manifest or any icon", () => {
    for (const p of [
      "/manifest.webmanifest",
      "/icon.svg",
      "/apple-icon.png",
      "/favicon.ico",
      "/icons/icon-192.png",
      "/icons/icon-512.png",
      "/icons/icon-maskable-512.png",
    ]) {
      expect(guarded(p), p).toBe(false);
    }
  });

  it("still guards real pages", () => {
    for (const p of ["/", "/new", "/settings", "/circle"]) {
      expect(guarded(p), p).toBe(true);
    }
  });

  it("also leaves any future route that starts with icon open, so keep private pages off that prefix", () => {
    expect(guarded("/icon-private")).toBe(false);
  });
});
