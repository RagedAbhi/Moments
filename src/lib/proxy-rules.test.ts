import { describe, expect, it } from "vitest";
import { bouncesSignedIn, isWelcomePath, sendsToWelcome } from "./proxy-rules";

const bounces = (path: string, query = "") =>
  bouncesSignedIn(path, new URLSearchParams(query));

describe("bouncesSignedIn (spec 0005 AC-8)", () => {
  it("still sends a signed in person away from sign in and sign up", () => {
    expect(bounces("/sign-in")).toBe(true);
    expect(bounces("/sign-up")).toBe(true);
    expect(bounces("/sign-up", "foo=bar")).toBe(true);
  });

  it("lets a signed in person open a sign up link that carries an invite", () => {
    expect(bounces("/sign-up", "invite=abc123")).toBe(false);
  });

  it("does not let an empty invite through, or an invite on sign in", () => {
    expect(bounces("/sign-up", "invite=")).toBe(true);
    expect(bounces("/sign-in", "invite=abc123")).toBe(true);
  });

  it("keeps the expired exception for a stale cookie", () => {
    expect(bounces("/sign-in", "expired=1")).toBe(false);
    expect(bounces("/sign-up", "expired=1")).toBe(false);
  });

  it("leaves other pages alone", () => {
    expect(bounces("/")).toBe(false);
    expect(bounces("/circle")).toBe(false);
    expect(bounces("/sign-upside")).toBe(false);
  });
});

import { handlesOwnSession } from "./proxy-rules";

describe("handlesOwnSession (spec 0006 AC-12)", () => {
  it("lets upload routes through for any method", () => {
    expect(handlesOwnSession("/api/uploads/sign", "POST", false)).toBe(true);
  });

  it("lets only Server Action POSTs to /new and /moments/[id]/edit through", () => {
    expect(handlesOwnSession("/api/cron/purge", "GET", false)).toBe(true); // spec 0026: a bearer secret, no cookie
    expect(handlesOwnSession("/new", "POST", true)).toBe(true);
    expect(handlesOwnSession("/new", "GET", false)).toBe(false);
    expect(handlesOwnSession("/new", "POST", false)).toBe(false);
    expect(handlesOwnSession("/moments/abc123/edit", "POST", true)).toBe(true);
    expect(handlesOwnSession("/moments/abc123/edit", "GET", false)).toBe(false);
    expect(handlesOwnSession("/moments/abc123/edit", "POST", false)).toBe(
      false,
    );
    expect(handlesOwnSession("/circle", "POST", true)).toBe(false);
    expect(handlesOwnSession("/api/other", "POST", false)).toBe(false);
  });
});

describe("welcome rules (spec 0018 AC-7)", () => {
  it("sends only the bare address to the welcome page", () => {
    expect(sendsToWelcome("/", "")).toBe(true);
    expect(sendsToWelcome("/", "?x=1")).toBe(false);
    expect(sendsToWelcome("/moments/abc", "")).toBe(false);
    expect(sendsToWelcome("/circle", "")).toBe(false);
  });

  it("knows the welcome path", () => {
    expect(isWelcomePath("/welcome")).toBe(true);
    expect(isWelcomePath("/welcomes")).toBe(false);
    expect(isWelcomePath("/")).toBe(false);
  });
});
