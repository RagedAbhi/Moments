// @vitest-environment happy-dom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FormState } from "@/lib/form-state";
import { ToastProvider } from "@/components/ui/toast";
import { OneTimeLink } from "@/components/ui/one-time-link";

// Spec 0005 AC-2, AC-5, AC-6, AC-8, AC-11. The Server Actions are replaced; their rules are tested in
// src/app/actions/circle.test.ts.

const actions = vi.hoisted(() => ({
  lookupPersonAction: vi.fn(),
  sendRequestAction: vi.fn(),
  cancelRequestAction: vi.fn(),
  respondRequestAction: vi.fn(),
  unfriendAction: vi.fn(),
  createInviteAction: vi.fn(),
  cancelInviteAction: vi.fn(),
  createFriendResetAction: vi.fn(),
}));
vi.mock("@/app/actions/circle", () => actions);
vi.mock("@/app/actions/auth", () => ({ createFriendResetAction: actions.createFriendResetAction }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { AddFriend } from "./add-friend";
import { FriendList, IncomingRequestRow } from "./friend-lists";
import { InviteLanding } from "./invite-landing";
import { CreateInvite, InviteRow } from "./invites";

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  for (const fn of Object.values(actions)) fn.mockReset();
  refresh.mockReset();
  delete (navigator as { share?: unknown }).share;
});

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const submit = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.submit(element.closest("form")!);
  });
};
const bob = { id: "b1", displayName: "Bob" };

describe("Add a friend (AC-2)", () => {
  const look = async (result: FormState) => {
    actions.lookupPersonAction.mockResolvedValue(result);
    wrap(<AddFriend />);
    fireEvent.change(screen.getByLabelText("Their username"), { target: { value: "bob" } });
    await submit(screen.getByRole("button", { name: "Find" }));
  };

  it("offers Send request for someone new, then shows Request sent with Cancel", async () => {
    actions.sendRequestAction.mockResolvedValue({ ok: true, status: "sent", message: "Request sent." });
    await look({ ok: true, person: bob, status: "none" });
    expect(await screen.findByText("Bob")).toBeTruthy();
    await submit(screen.getByRole("button", { name: "Send request" }));
    expect(await screen.findByText("Request sent")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send request" })).toBeNull();
  });

  it("shows Cancel for a request already sent, and goes back to Send request after cancelling", async () => {
    actions.cancelRequestAction.mockResolvedValue({ ok: true, status: "none", message: "Request cancelled." });
    await look({ ok: true, person: bob, status: "sent" });
    await submit(await screen.findByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("button", { name: "Send request" })).toBeTruthy();
  });

  it("shows They asked you with Accept", async () => {
    actions.respondRequestAction.mockResolvedValue({ ok: true, status: "accepted", message: "Request accepted." });
    await look({ ok: true, person: bob, status: "received" });
    expect(await screen.findByText("They asked you")).toBeTruthy();
    await submit(screen.getByRole("button", { name: "Accept" }));
    expect(await screen.findByText("Already in your Circle")).toBeTruthy();
  });

  it("shows Already in your Circle without buttons", async () => {
    await look({ ok: true, person: bob, status: "accepted" });
    expect(await screen.findByText("Already in your Circle")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Send request|Accept|Cancel/ })).toBeNull();
  });

  it("says That is you for your own username", async () => {
    await look({ person: bob, status: "self" });
    expect(await screen.findByText("That is you.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send request" })).toBeNull();
  });

  it("shows the not found wording as an alert", async () => {
    await look({ message: "No one has that username.", values: { username: "bob" } });
    expect((await screen.findByText("No one has that username.")).closest("[role=alert]")).not.toBeNull();
  });

  it("shows the limit message as an alert", async () => {
    await look({ message: "Too many lookups. Please try again later.", values: { username: "bob" } });
    expect((await screen.findByText(/Too many lookups/)).closest("[role=alert]")).not.toBeNull();
  });
});

describe("Your Circle and the unfriend dialog (AC-1, AC-5, AC-9, AC-11)", () => {
  const friends = [
    { id: "f1", displayName: "Ann", canHelp: false },
    { id: "f2", displayName: "Zed", canHelp: true },
  ];

  it("points an empty Circle to Add a friend and Invite someone", () => {
    wrap(<FriendList friends={[]} />);
    expect(screen.getByText("Your Circle is empty")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Add a friend" }).getAttribute("href")).toBe("#add-friend");
    expect(screen.getByRole("link", { name: "Invite someone" }).getAttribute("href")).toBe("#invite");
  });

  it("hides Help them back in until More is pressed, and only offers More where canHelp is true", () => {
    wrap(<FriendList friends={friends} />);
    expect(screen.queryByRole("button", { name: "Help them back in" })).toBeNull();
    expect(screen.queryByRole("button", { name: "More options for Ann" })).toBeNull();
    const more = screen.getByRole("button", { name: "More options for Zed" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("button", { name: "Help them back in" })).toHaveLength(1);
    fireEvent.click(more);
    expect(screen.queryByRole("button", { name: "Help them back in" })).toBeNull();
  });

  it("makes no reset link until confirmed, and Cancel changes nothing", async () => {
    wrap(<FriendList friends={friends} />);
    fireEvent.click(screen.getByRole("button", { name: "More options for Zed" }));
    fireEvent.click(screen.getByRole("button", { name: "Help them back in" }));
    const dialog = screen.getByRole("heading", { name: "Help Zed back in", hidden: true }).closest("dialog")!;
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.textContent).toContain("Make a password reset link for Zed");
    expect(actions.createFriendResetAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Cancel" }).find((b) => dialog.contains(b))!);
    expect(dialog.hasAttribute("open")).toBe(false);
    expect(actions.createFriendResetAction).not.toHaveBeenCalled();
  });

  it("asks first, with the promised wording, and cancelling changes nothing", async () => {
    wrap(<FriendList friends={friends} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Ann from your Circle" }));
    const dialog = document.querySelector("dialog")!;
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.textContent).toContain("Remove Ann from your Circle? Moments you shared stay as they are.");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(dialog.hasAttribute("open")).toBe(false);
    expect(actions.unfriendAction).not.toHaveBeenCalled();
  });

  it("removes only after confirming, then closes", async () => {
    actions.unfriendAction.mockResolvedValue({ ok: true, status: "none", message: "Removed from your Circle." });
    wrap(<FriendList friends={friends} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Ann from your Circle" }));
    const dialog = document.querySelector("dialog")!;
    await act(async () => {
      fireEvent.submit(dialog.querySelector("form")!);
    });
    expect(actions.unfriendAction).toHaveBeenCalledTimes(1);
    const sent = actions.unfriendAction.mock.calls[0][1] as FormData;
    expect(sent.get("personId")).toBe("f1");
    await waitFor(() => expect(dialog.hasAttribute("open")).toBe(false));
  });

  it("keeps the dialog open and shows the failure inside it", async () => {
    actions.unfriendAction.mockResolvedValue({ message: "Something went wrong. Please try again." });
    wrap(<FriendList friends={friends} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Ann from your Circle" }));
    const dialog = document.querySelector("dialog")!;
    await act(async () => {
      fireEvent.submit(dialog.querySelector("form")!);
    });
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.textContent).toContain("Something went wrong");
  });

  it("moves focus to the heading when a row goes away", () => {
    const Heading = ({ list }: { list: typeof friends }) => (
      <ToastProvider>
        <h2 id="your-circle-heading" tabIndex={-1}>
          Your Circle
        </h2>
        <FriendList friends={list} />
      </ToastProvider>
    );
    const { rerender } = render(<Heading list={friends} />);
    rerender(<Heading list={friends.slice(1)} />);
    expect(document.activeElement?.id).toBe("your-circle-heading");
  });

  it("refreshes the lists when a request answer comes back stale", async () => {
    actions.respondRequestAction.mockResolvedValue({ message: "That has already changed. Refreshing.", stale: true });
    wrap(
      <ul>
        <IncomingRequestRow person={bob} />
      </ul>,
    );
    await submit(screen.getByRole("button", { name: "Accept Bob" }));
    expect(refresh).toHaveBeenCalled();
  });
});

describe("One time link panel (AC-6)", () => {
  it("copies the link and says so", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<OneTimeLink name="x" label="Link" link="https://moments.test/a" intro="Hi" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    });
    expect(writeText).toHaveBeenCalledWith("https://moments.test/a");
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("hides Share where the browser has no share sheet", () => {
    render(<OneTimeLink name="x" label="Link" link="https://moments.test/a" intro="Hi" shareTitle="Join me on Moments" />);
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
  });

  it("shows Share where it exists and shares the title and the link", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    render(<OneTimeLink name="x" label="Link" link="https://moments.test/a" intro="Hi" shareTitle="Join me on Moments" />);
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Share" }));
    });
    expect(share).toHaveBeenCalledWith({ title: "Join me on Moments", text: "https://moments.test/a" });
  });

  it("shows no Share button for a link without a share title (a reset link)", () => {
    Object.defineProperty(navigator, "share", { value: vi.fn(), configurable: true });
    render(<OneTimeLink name="x" label="Link" link="https://moments.test/a" intro="Hi" />);
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
  });
});

describe("Invite someone (AC-6, AC-7)", () => {
  it("shows the new link once, can dismiss it, and a second link replaces the first", async () => {
    actions.createInviteAction
      .mockResolvedValueOnce({ ok: true, link: "https://moments.test/sign-up?invite=one", expiresAt: "2030-01-01T00:00:00.000Z" })
      .mockResolvedValueOnce({ ok: true, link: "https://moments.test/sign-up?invite=two", expiresAt: "2030-01-01T00:00:00.000Z" });
    wrap(<CreateInvite />);

    await submit(screen.getByRole("button", { name: "Make an invite link" }));
    expect((await screen.findByLabelText("Your invite link") as HTMLInputElement).value).toContain("invite=one");

    await submit(screen.getByRole("button", { name: "Make an invite link" }));
    await waitFor(() => expect((screen.getByLabelText("Your invite link") as HTMLInputElement).value).toContain("invite=two"));
    expect(screen.getAllByLabelText("Your invite link")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByLabelText("Your invite link")).toBeNull();
  });

  it("shows the limit message", async () => {
    actions.createInviteAction.mockResolvedValue({ message: "You already have 5 open invite links. Cancel one first." });
    wrap(<CreateInvite />);
    await submit(screen.getByRole("button", { name: "Make an invite link" }));
    expect((await screen.findByText(/Cancel one first/)).closest("[role=alert]")).not.toBeNull();
  });

  it("lists dates and Cancel for an open link, and never a link or token", () => {
    const { container } = wrap(
      <ul>
        <InviteRow invite={{ id: "i1", createdAt: "2030-01-01T00:00:00.000Z", expiresAt: "2030-01-08T00:00:00.000Z" }} />
      </ul>,
    );
    expect(container.textContent).toContain("Made");
    expect(container.textContent).toContain("Works until");
    expect(screen.getByRole("button", { name: "Cancel this invite link" })).toBeTruthy();
    expect(container.querySelector("input[type=text], input[readonly]")).toBeNull();
    expect(container.innerHTML).not.toContain("invite=");
  });
});

describe("Signed in invite landing (AC-8)", () => {
  const inviter = { id: "i1", displayName: "Ivy" };
  const landing = (initial: Parameters<typeof InviteLanding>[0]["initial"]) =>
    wrap(<InviteLanding inviter={inviter} initial={initial} />);

  it("offers Send request to someone new and updates after sending", async () => {
    actions.sendRequestAction.mockResolvedValue({ ok: true, status: "sent", message: "Request sent." });
    landing("none");
    await submit(screen.getByRole("button", { name: "Send request" }));
    expect(await screen.findByText("Request already sent.")).toBeTruthy();
  });

  it("offers Accept when they already asked you", async () => {
    actions.respondRequestAction.mockResolvedValue({ ok: true, status: "accepted", message: "Request accepted." });
    landing("received");
    expect(screen.getByText("Ivy already asked you.")).toBeTruthy();
    await submit(screen.getByRole("button", { name: "Accept" }));
    expect(await screen.findByText("You are already friends.")).toBeTruthy();
  });

  it.each([
    ["accepted", "You are already friends."],
    ["sent", "Request already sent."],
    ["self", "This is your own invite link."],
  ] as const)("says %s with no buttons", (status, text) => {
    landing(status);
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
