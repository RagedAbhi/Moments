import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_RESPONSE_HEADERS, adminMarker } from "./admin-gate";
import { isAdminPath } from "./proxy-rules";

// Spec 0022 AC-1, AC-10, AC-11 and the walk tests.

describe("isAdminPath (AC-1)", () => {
  it("is true for /admin and everything under it", () => {
    for (const p of ["/admin", "/admin/", "/admin/anything", "/admin/a/b"])
      expect(isAdminPath(p)).toBe(true);
  });

  it("is false for every other address", () => {
    for (const p of [
      "/",
      "/foo",
      "/administrator",
      "/adminx",
      "/settings",
      "/x/admin",
    ])
      expect(isAdminPath(p)).toBe(false);
  });
});

describe("gate marker and headers (AC-10, AC-11)", () => {
  it("is keyed and stable", () => {
    process.env.SESSION_SECRET = "s".repeat(40);
    const first = adminMarker();
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    process.env.SESSION_SECRET = "t".repeat(40);
    expect(adminMarker()).not.toBe(first);
  });

  it("carries the three admin headers", () => {
    expect(ADMIN_RESPONSE_HEADERS).toEqual({
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    });
  });
});

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name))
      out.push(full);
  }
  return out;
}
const SRC = join(__dirname, "..");
const files = () => [...walk(SRC), ...walk(join(SRC, "..", "scripts"))];

describe("walk tests", () => {
  it("only verifyAdmin builds an admin actor (AC-10)", () => {
    // `lib/data/audit.ts` names an admin as the actor of a log line (a record, not an authority), so it is not a builder.
    const builders = files().filter(
      (f) =>
        !f.replace(/\\/g, "/").endsWith("/lib/data/audit.ts") &&
        /kind:\s*"admin"\s*,\s*id/.test(readFileSync(f, "utf8")),
    );
    expect(
      builders.map((f) => f.replace(/\\/g, "/").split("/src/")[1]),
    ).toEqual(["lib/admin-session.ts"]);
  });

  it("nothing edits or deletes an AdminEvent (AC-8)", () => {
    const bad =
      /AdminEvent\s*\.\s*(update|delete|findOneAndUpdate|findOneAndDelete|findOneAndReplace|findByIdAnd|replaceOne|bulkWrite|remove|drop)/;
    expect(files().filter((f) => bad.test(readFileSync(f, "utf8")))).toEqual(
      [],
    );
  });

  it("nothing edits, replaces or deletes an AuditEvent (spec 0023 AC-2)", () => {
    const bad =
      /AuditEvent\s*\.\s*(update|delete|findOneAndUpdate|findOneAndDelete|findOneAndReplace|findByIdAnd|replaceOne|bulkWrite|remove|drop|collection)/;
    expect(files().filter((f) => bad.test(readFileSync(f, "utf8")))).toEqual(
      [],
    );
  });

  it("nothing writes an AuditAnchor in this feature (spec 0023 AC-12)", () => {
    const bad = /AuditAnchor\s*\.\s*(create|insertMany|updateOne|findOneAndUpdate|findOneAndReplace|replaceOne|bulkWrite|collection)/;
    expect(files().filter((f) => bad.test(readFileSync(f, "utf8")))).toEqual(
      [],
    );
  });

  it("nothing names /admin in robots, the sitemap or app links (AC-11)", () => {
    const named = files().filter(
      (f) =>
        /robots|sitemap/.test(f) && /\/admin/.test(readFileSync(f, "utf8")),
    );
    expect(named).toEqual([]);
  });
});
