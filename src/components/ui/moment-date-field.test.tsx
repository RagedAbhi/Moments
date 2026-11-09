// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { formatEventDate, toEventDate, type DateParts } from "@/lib/event-date";
import { MomentDateField } from "./moment-date-field";

// Spec 0006 AC-3

function Harness({ start }: { start: DateParts }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <MomentDateField value={value} onChange={setValue} />
      <output data-testid="out">{toEventDate(value) ?? "none"}</output>
    </>
  );
}

const out = () => screen.getByTestId("out").textContent;
const option = (select: HTMLElement, text: string) =>
  [...select.querySelectorAll("option")].find((o) => o.textContent === text);

describe("MomentDateField", () => {
  it("cannot choose a day until a month is chosen", () => {
    render(<Harness start={{ year: "1998", month: "", day: "" }} />);
    expect((screen.getByLabelText("Day, optional") as HTMLSelectElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Month, optional"), { target: { value: "6" } });
    expect((screen.getByLabelText("Day, optional") as HTMLSelectElement).disabled).toBe(false);
  });

  it("builds year only, year and month, and a full date", () => {
    render(<Harness start={{ year: "1998", month: "", day: "" }} />);
    expect(out()).toBe("1998");
    fireEvent.change(screen.getByLabelText("Month, optional"), { target: { value: "6" } });
    expect(out()).toBe("1998-06");
    fireEvent.change(screen.getByLabelText("Day, optional"), { target: { value: "15" } });
    expect(out()).toBe("1998-06-15");
  });

  it("lists only real days, including 29 February in a leap year", () => {
    render(<Harness start={{ year: "2000", month: "2", day: "" }} />);
    const day = screen.getByLabelText("Day, optional");
    expect(option(day, "29")).toBeTruthy();
    expect(option(day, "30")).toBeUndefined();
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2001" } });
    expect(option(screen.getByLabelText("Day, optional"), "29")).toBeUndefined();
  });

  it("clears a day that stops existing", () => {
    render(<Harness start={{ year: "1998", month: "1", day: "31" }} />);
    fireEvent.change(screen.getByLabelText("Month, optional"), { target: { value: "2" } });
    expect(out()).toBe("1998-02");
    expect((screen.getByLabelText("Day, optional") as HTMLSelectElement).value).toBe("");
  });

  it("clears 29 February when the year is not a leap year", () => {
    render(<Harness start={{ year: "2000", month: "2", day: "29" }} />);
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2001" } });
    expect(out()).toBe("2001-02");
  });

  it("clears the day when the month is cleared", () => {
    render(<Harness start={{ year: "1998", month: "6", day: "15" }} />);
    fireEvent.change(screen.getByLabelText("Month, optional"), { target: { value: "" } });
    expect(out()).toBe("1998");
  });

  it("refuses a year outside 1850 to 2100 with words", () => {
    render(<Harness start={{ year: "1849", month: "", day: "" }} />);
    expect(screen.getByText("Enter a year from 1850 to 2100.")).toBeTruthy();
    expect(out()).toBe("none");
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "1850" } });
    expect(screen.queryByText("Enter a year from 1850 to 2100.")).toBeNull();
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2101" } });
    expect(out()).toBe("none");
  });
});

describe("formatEventDate", () => {
  it("shows the three forms in words", () => {
    expect(formatEventDate("1998")).toBe("1998");
    expect(formatEventDate("1998-06")).toBe("June 1998");
    expect(formatEventDate("1998-06-15")).toBe("15 June 1998");
    expect(formatEventDate("1998-06-05")).toBe("5 June 1998");
  });
});
