import { describe, expect, it } from "vitest";
import { groupLabel } from "./feed-groups";

// Spec 0013 AC-10 and AC-5.

describe("groupLabel", () => {
  const now = new Date(2026, 10, 13, 15, 0); // 13 November 2026, local

  it("says Today, Yesterday and This week by local calendar days", () => {
    expect(groupLabel(new Date(2026, 10, 13, 0, 5), now)).toBe("Today");
    expect(groupLabel(new Date(2026, 10, 12, 23, 59), now)).toBe("Yesterday");
    expect(groupLabel(new Date(2026, 10, 11, 9, 0), now)).toBe("This week");
    expect(groupLabel(new Date(2026, 10, 7, 9, 0), now)).toBe("This week");
  });

  it("gives a month heading from 7 days back, with the year only when it is not this year", () => {
    expect(groupLabel(new Date(2026, 10, 6, 9, 0), now)).toBe("November");
    expect(groupLabel(new Date(2026, 9, 2, 9, 0), now)).toBe("October");
    expect(groupLabel(new Date(2025, 9, 2, 9, 0), now)).toBe("October 2025");
  });

  it("counts a time in the future as Today and reads ISO strings", () => {
    expect(groupLabel(new Date(2026, 10, 14, 1, 0), now)).toBe("Today");
    expect(groupLabel(new Date(2026, 10, 12, 12, 0).toISOString(), now)).toBe("Yesterday");
  });
});
