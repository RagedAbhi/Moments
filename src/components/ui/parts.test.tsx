// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Banner } from "./banner";
import { Button } from "./button";
import { Field, TextArea } from "./field";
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

describe("Skeleton", () => {
  it("is busy, hides its shapes, and says Loading once", () => {
    const { container } = render(<Skeleton />);
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
    expect(screen.getByText("Loading…")).toBeTruthy();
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
