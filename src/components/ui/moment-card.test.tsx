// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stubImageComplete } from "@/test/image-stub";
import { MomentCard, type MomentCardProps } from "./moment-card";

// AC-9, AC-15a, and spec 0013 AC-14.

const base: MomentCardProps = {
  id: "m1",
  title: "Nani's birthday",
  eventDate: "2026-08-14",
  photoCount: 0,
  companions: [],
  href: "/moments/m1",
};

const people = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    displayName: `Person ${i}`,
  }));

describe("MomentCard", () => {
  let restore: () => void;
  beforeEach(() => void (restore = stubImageComplete(false)));
  afterEach(() => restore());

  it("is one link to the Moment, named by the title", () => {
    render(<MomentCard {...base} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("/moments/m1");
    expect(links[0].textContent).toBe("Nani's birthday");
  });

  it("shows a gradient, not an image, when there is no photo", () => {
    const { container } = render(<MomentCard {...base} />);
    expect(container.querySelector("img")).toBeNull();
    expect(
      container.querySelector("[style*='linear-gradient']"),
    ).not.toBeNull();
  });

  it("wraps the placeholder: the sixth color pairs with the first", () => {
    // Find an id that hashes to 6, then check its gradient ends at avatar-1.
    const id = Array.from({ length: 500 }, (_, i) => `m${i}`).find(
      (candidate) => {
        const { container, unmount } = render(
          <MomentCard {...base} id={candidate} />,
        );
        const style =
          container
            .querySelector("[style*='linear-gradient']")
            ?.getAttribute("style") ?? "";
        unmount();
        return style.includes("var(--avatar-6), var(--avatar-1)");
      },
    );
    expect(id).toBeDefined();
  });

  it("shows the cover with +4 for five photos", () => {
    const { container } = render(
      <MomentCard
        {...base}
        photoUrl="https://example.test/a.jpg"
        photoCount={5}
      />,
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "https://example.test/a.jpg",
    );
    expect(screen.getByText("+4")).toBeTruthy();
  });

  it("shows no +N for a single photo", () => {
    render(
      <MomentCard
        {...base}
        photoUrl="https://example.test/a.jpg"
        photoCount={1}
      />,
    );
    expect(screen.queryByText(/^\+\d/)).toBeNull();
  });

  it("shows the story excerpt only when there is a story", () => {
    const { rerender } = render(<MomentCard {...base} />);
    expect(screen.queryByText("A long day.")).toBeNull();
    rerender(<MomentCard {...base} story="A long day." />);
    expect(screen.getByText("A long day.")).toBeTruthy();
  });

  it("shows the place only when set", () => {
    const { rerender } = render(<MomentCard {...base} />);
    expect(screen.queryByText("Pune")).toBeNull();
    rerender(<MomentCard {...base} place="Pune" />);
    expect(screen.getByText("Pune")).toBeTruthy();
  });

  it("shows the event date as that calendar day, whatever the viewer's time zone", () => {
    render(<MomentCard {...base} eventDate="2026-08-14" />);
    expect(screen.getByText("14 August 2026")).toBeTruthy();
  });

  it("reads a year only or month only date as it was given (spec 0013 AC-14)", () => {
    const { rerender } = render(<MomentCard {...base} eventDate="1998" />);
    expect(screen.getByText("1998")).toBeTruthy();
    rerender(<MomentCard {...base} eventDate="1998-06" />);
    expect(screen.getByText("June 1998")).toBeTruthy();
  });

  it("uses the serif title and no gradient overlay on a photo card", () => {
    const { container } = render(<MomentCard {...base} photoUrl="https://example.test/a.jpg" photoCount={2} />);
    expect(screen.getByRole("link").closest("h3")?.className).toContain("font-serif");
    expect(container.innerHTML).not.toContain("bg-gradient");
  });

  it("shows four companion circles then the count beyond them", () => {
    const { container } = render(
      <MomentCard {...base} companions={people(6)} />,
    );
    expect(container.textContent).toContain("+2");
  });
});
