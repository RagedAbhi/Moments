// @vitest-environment happy-dom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Banner } from "./banner";
import { Button } from "./button";
import { Field, TextArea } from "./field";
import { PickerField } from "./picker-field";
import { ProgressBar } from "./progress-bar";
import { Skeleton } from "./skeleton";

// AC-6, AC-10, AC-12

describe("Banner", () => {
  it("announces danger at once and others politely, always with an icon and words", () => {
    const { container, rerender } = render(
      <Banner tone="danger">Wrong password</Banner>,
    );
    expect(screen.getByRole("alert").textContent).toBe("Wrong password");
    expect(container.querySelector("svg")).not.toBeNull();
    rerender(<Banner tone="success">Saved</Banner>);
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("renders nothing without a message", () => {
    const { container } = render(<Banner tone="danger">{undefined}</Banner>);
    expect(container.innerHTML).toBe("");
  });
});

describe("Button", () => {
  it("is blocked and marked busy while working", () => {
    render(<Button busy>Save</Button>);
    const button = screen.getByRole("button");
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
  });

  it("is a plain button, not a submit, unless asked", () => {
    render(<Button>Hi</Button>);
    expect(screen.getByRole("button").getAttribute("type")).toBe("button");
  });
});

describe("Field", () => {
  it("connects label, hint and error, and flags the input invalid", () => {
    render(<Field label="Name" name="n" hint="Your name" error="Required" />);
    const input = screen.getByLabelText("Name");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const described = input
      .getAttribute("aria-describedby")!
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(["Required", "Your name"]);
  });
});

describe("ProgressBar", () => {
  it("exposes its value and is named by the file", () => {
    render(<ProgressBar fileName="IMG_1.jpg" percent={42.4} />);
    const bar = screen.getByRole("progressbar", { name: "IMG_1.jpg" });
    expect(bar.getAttribute("aria-valuenow")).toBe("42");
    expect(screen.getByText("42%")).toBeTruthy();
  });

  it("announces a failure with its message", () => {
    render(
      <ProgressBar
        fileName="IMG_1.jpg"
        percent={0}
        error="Upload failed"
        retry={<button>Retry</button>}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Upload failed");
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText("Retry")).toBeTruthy();
  });
});

describe("Skeleton", () => {
  it("is busy, hides its shapes, and says Loading once", () => {
    const { container } = render(<Skeleton />);
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
    expect(screen.getByText("Loading…")).toBeTruthy();
  });
});

describe("PickerField", () => {
  const options = [
    { id: "a", displayName: "Maya" },
    { id: "b", displayName: "Dev" },
  ];

  it("announces how many are selected", () => {
    render(<PickerField legend="Companions" name="c" options={options} />);
    expect(screen.getByText("No one selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Maya" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Dev" }));
    expect(screen.getByText("2 selected")).toBeTruthy();
  });
});

describe("soft fields (spec 0014 AC-13)", () => {
  it("only the soft variant gets the soft classes, and the default is unchanged", () => {
    render(
      <>
        <Field variant="soft" label="Soft" name="a" />
        <Field label="Plain" name="b" />
        <TextArea variant="soft" label="Words" name="c" error="Too long." />
      </>,
    );
    expect(screen.getByLabelText("Soft").className).toContain("bg-raised");
    expect(screen.getByLabelText("Plain").className).toContain("border-border-strong");
    expect(screen.getByLabelText("Plain").className).not.toContain("bg-raised");
    const words = screen.getByLabelText("Words");
    expect(words.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Too long.")).toBeTruthy();
  });
});
