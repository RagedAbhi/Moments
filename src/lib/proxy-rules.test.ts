import { describe, expect, it } from "vitest";
import { bouncesSignedIn } from "./proxy-rules";

const bounces = (path: string, query = "") => bouncesSignedIn(path, new URLSearchParams(query));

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
