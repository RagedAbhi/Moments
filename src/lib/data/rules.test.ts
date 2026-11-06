import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "./cursor";
import {
  eventSortKeyFor,
  isMomentKeepsakeKey,
  thumbKeyFor,
  isValidDisplayName,
  isValidPassword,
  isValidUsername,
  normalizeUsername,
  parseEventDate,
} from "./rules";

describe("username (AC-1)", () => {
  it("normalizes casing and whitespace", () => {
    expect(normalizeUsername("  Abhi_01 ")).toBe("abhi_01");
  });

  it("accepts 3 to 24 characters from a-z, 0-9 and _", () => {
    expect(isValidUsername("abc")).toBe(true);
    expect(isValidUsername("a".repeat(24))).toBe(true);
    expect(isValidUsername("user_123")).toBe(true);
  });

  it("refuses too short, too long and other characters", () => {
    expect(isValidUsername("ab")).toBe(false);
    expect(isValidUsername("a".repeat(25))).toBe(false);
    expect(isValidUsername("has space")).toBe(false);
    expect(isValidUsername("dash-ed")).toBe(false);
    expect(isValidUsername("ünïcode")).toBe(false);
    expect(isValidUsername("UPPER")).toBe(false); // must be normalized first
  });
});

describe("display name and password", () => {
  it("display name is 1 to 40 characters after trimming", () => {
    expect(isValidDisplayName("  ")).toBe(false);
    expect(isValidDisplayName("Mum")).toBe(true);
    expect(isValidDisplayName("x".repeat(41))).toBe(false);
  });

  it("password is 8 to 128 characters with no composition rules", () => {
    expect(isValidPassword("1234567")).toBe(false);
    expect(isValidPassword("12345678")).toBe(true);
    expect(isValidPassword("x".repeat(128))).toBe(true);
    expect(isValidPassword("x".repeat(129))).toBe(false);
  });
});

describe("eventDate (AC-3, AC-9)", () => {
  it("accepts YYYY, YYYY-MM and YYYY-MM-DD", () => {
    expect(parseEventDate("1998")?.year).toBe(1998);
    expect(parseEventDate("1998-06")).not.toBeNull();
    expect(parseEventDate("1998-06-15")).not.toBeNull();
  });

  it("derives the sort key as the first day of the period, UTC", () => {
    expect(parseEventDate("1998")?.eventSortKey.toISOString()).toBe("1998-01-01T00:00:00.000Z");
    expect(parseEventDate("1998-06")?.eventSortKey.toISOString()).toBe("1998-06-01T00:00:00.000Z");
    expect(parseEventDate("1998-06-15")?.eventSortKey.toISOString()).toBe("1998-06-15T00:00:00.000Z");
  });

  it("a year only date sorts before a dated one in the same year", () => {
    expect(eventSortKeyFor("1998").getTime()).toBeLessThan(eventSortKeyFor("1998-06-15").getTime());
  });

  it("refuses dates that are not real", () => {
    expect(parseEventDate("2023-02-29")).toBeNull(); // not a leap year
    expect(parseEventDate("2024-02-29")).not.toBeNull(); // leap year
    expect(parseEventDate("2023-04-31")).toBeNull();
    expect(parseEventDate("2023-13")).toBeNull();
    expect(parseEventDate("2023-00-10")).toBeNull();
    expect(parseEventDate("2023-06-00")).toBeNull();
  });

  it("refuses years outside 1850 to 2100 and malformed text", () => {
    expect(parseEventDate("1849")).toBeNull();
    expect(parseEventDate("1850")).not.toBeNull();
    expect(parseEventDate("2100-12-31")).not.toBeNull();
    expect(parseEventDate("2101")).toBeNull();
    expect(parseEventDate("98")).toBeNull();
    expect(parseEventDate("1998-6-5")).toBeNull();
    expect(parseEventDate("1998-06-15T00:00")).toBeNull();
    expect(parseEventDate("")).toBeNull();
  });

  it("allows future dates", () => {
    expect(parseEventDate("2099-12-31")).not.toBeNull();
  });
});


describe("Keepsake keys (AC-17)", () => {
  const id = "665f1c2e8a1b2c3d4e5f6a7b";
  const uuid = "123e4567-e89b-42d3-a456-426614174000";

  it("accepts only moments/<id>/<uuid>.jpg for that Moment", () => {
    expect(isMomentKeepsakeKey(`moments/${id}/${uuid}.jpg`, id)).toBe(true);
    expect(isMomentKeepsakeKey(`moments/${id}/${uuid}.jpg`, "665f1c2e8a1b2c3d4e5f6a7c")).toBe(false);
    expect(isMomentKeepsakeKey(`moments/${id}/${uuid}-thumb.jpg`, id)).toBe(false);
    expect(isMomentKeepsakeKey(`moments/${id}/echoes/${id}/${uuid}.jpg`, id)).toBe(false);
    expect(isMomentKeepsakeKey(`moments/${id}/${uuid}xjpg`, id)).toBe(false);
  });

  it("builds the thumbnail twin", () => {
    expect(thumbKeyFor(`moments/${id}/${uuid}.jpg`)).toBe(`moments/${id}/${uuid}-thumb.jpg`);
  });
});

describe("cursor (AC-8)", () => {
  it("round trips and refuses junk", () => {
    const oid = new Types.ObjectId();
    const at = new Date("2024-05-05T10:00:00.123Z");
    const back = decodeCursor(encodeCursor(at, oid));
    expect(back.createdAt.getTime()).toBe(at.getTime());
    expect(back.id.equals(oid)).toBe(true);
    for (const bad of ["", "abc", Buffer.from("1:2:3").toString("base64url"), Buffer.from("x:" + oid).toString("base64url")]) {
      expect(() => decodeCursor(bad)).toThrow();
    }
  });
});
