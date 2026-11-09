import { beforeAll, describe, expect, it } from "vitest";

// Spec 0006 AC-10: the reservation token

beforeAll(() => {
  process.env.SESSION_SECRET = "a-test-secret-that-is-at-least-32-characters-long";
});

const user = "64b000000000000000000001";
const other = "64b000000000000000000002";
const moment = "64b0000000000000000000aa";
const otherMoment = "64b0000000000000000000bb";

describe("reservation token", () => {
  it("round trips for the same person and Moment", async () => {
    const { makeReservation, checkReservation } = await import("./reservation");
    const token = makeReservation(user, moment);
    expect(checkReservation(token, user, moment)).toEqual({ valid: true, expired: false });
  });

  it("is refused for another person or another Moment id", async () => {
    const { makeReservation, checkReservation } = await import("./reservation");
    const token = makeReservation(user, moment);
    expect(checkReservation(token, other, moment).valid).toBe(false);
    expect(checkReservation(token, user, otherMoment).valid).toBe(false);
  });

  it("is refused when tampered with", async () => {
    const { makeReservation, checkReservation } = await import("./reservation");
    const token = makeReservation(user, moment);
    const [payload, signature] = token.split(".");
    const forged = Buffer.from(`${other}:${moment}:${Date.now() + 1e9}`).toString("base64url");
    expect(checkReservation(`${forged}.${signature}`, other, moment).valid).toBe(false);
    expect(checkReservation(`${payload}.${signature.slice(0, -2)}AA`, user, moment).valid).toBe(false);
    expect(checkReservation("", user, moment).valid).toBe(false);
    expect(checkReservation("not-a-token", user, moment).valid).toBe(false);
    expect(checkReservation(undefined, user, moment).valid).toBe(false);
    expect(checkReservation(`${payload}.${signature}.x`, user, moment).valid).toBe(false);
  });

  it("expires after 6 hours but stays genuine", async () => {
    const { makeReservation, checkReservation, RESERVATION_TTL_MS } = await import("./reservation");
    const start = 1_700_000_000_000;
    const token = makeReservation(user, moment, start);
    expect(checkReservation(token, user, moment, start + RESERVATION_TTL_MS - 1).expired).toBe(false);
    expect(checkReservation(token, user, moment, start + RESERVATION_TTL_MS + 1)).toEqual({
      valid: true,
      expired: true,
    });
  });

  it("is refused when signed with a different secret", async () => {
    const { makeReservation } = await import("./reservation");
    const token = makeReservation(user, moment);
    process.env.SESSION_SECRET = "another-secret-that-is-also-32-characters-long!!";
    const { checkReservation } = await import("./reservation");
    expect(checkReservation(token, user, moment).valid).toBe(false);
    process.env.SESSION_SECRET = "a-test-secret-that-is-at-least-32-characters-long";
  });
});
