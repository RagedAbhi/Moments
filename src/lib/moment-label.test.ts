import { describe, expect, it } from "vitest";
import { precisionNote } from "./event-date";
import { momentLabel } from "./moment-label";

// Spec 0014 AC-4.
describe("momentLabel", () => {
  it("uses the title when there is one", () => {
    expect(momentLabel("Beach day", "2019-07-14")).toBe("Beach day");
    expect(momentLabel("  Beach day  ", "2019-07-14")).toBe("Beach day");
  });

  it("names an untitled Moment by its date, in full, month only or year only", () => {
    expect(momentLabel("", "1998-06-15")).toBe("Moment from 15 June 1998");
    expect(momentLabel("  ", "1998-06")).toBe("Moment from June 1998");
    expect(momentLabel("", "1998")).toBe("Moment from 1998");
  });
});

describe("precisionNote (spec 0014 AC-14)", () => {
  it("explains a partial date and says nothing for a full one", () => {
    expect(precisionNote("1998")).toBe("Year only. No month or day is saved.");
    expect(precisionNote("1998-06")).toBe("Month only. No day is saved.");
    expect(precisionNote("1998-06-15")).toBeNull();
    expect(precisionNote(null)).toBeNull();
  });
});
