// @vitest-environment happy-dom
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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
  sendInviteEmailAction: vi.fn(),
  addFriendByEmailAction: vi.fn(),
  resendInviteEmailAction: vi.fn(),
}));
vi.mock("@/app/actions/circle", () => actions);
const refresh = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }) }));

import { FriendActions } from "@/components/profile/friend-actions";
import { CircleSearch } from "./circle-search";
import { IncomingRequestRow } from "./friend-lists";
import { InviteLanding } from "./invite-landing";
import { InviteByEmail } from "./invite-by-email";
import { CreateInvite, InviteRow } from "./invites";

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as unknown as Record<
    string,
    unknown
  >;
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
  push.mockReset();
  vi.unstubAllGlobals();
  delete (navigator as { share?: unknown }).share;
});

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const submit = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.submit(element.closest("form")!);
  });
};
const bob = { id: "b1", displayName: "Bob" };

/** The popover panel of the actions menu on one friend's row. It is the trigger's next sibling. */
const panelOf = (name: string) =>
  screen.getByRole("button", { name: `Actions for ${name}` })
    .nextElementSibling as HTMLElement;
const menuItem = (name: string, label: string) =>
  within(panelOf(name)).getByRole("menuitem", { name: label, hidden: true });

describe("Circle search (spec 0016 AC-8, AC-9)", () => {
  const found = (people: unknown[], status = 200) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({
        ok: status === 200,
        status,
        json: async () => ({ people }),
      });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  const type = (value: string) =>
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Find people by username" }),
      { target: { value } },
    );
  const person = (status: string, extra: Record<string, unknown> = {}) => ({
    id: "b1",
    displayName: "Bob",
    username: "bobby",
    status,
    ...extra,
  });

  it("searches nothing under 2 characters, and has no Find button", async () => {
    const fetchMock = found([]);
    wrap(<CircleSearch />);
    type("b");
    await new Promise((r) => setTimeout(r, 450));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Find" })).toBeNull();
  });

  it("waits for a pause, then asks once for what you typed", async () => {
    const fetchMock = found([person("none")]);
    wrap(<CircleSearch />);
    type("bo");
    type("bob");
    await screen.findByText("Bob");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/people/search?q=bob");
    expect(screen.getByText("@bobby")).toBeTruthy();
    expect(screen.getByText("1 person found")).toBeTruthy();
  });

  it("offers Add as friend for someone new, then shows Request sent with Cancel", async () => {
    found([person("none")]);
    actions.sendRequestAction.mockResolvedValue({
      ok: true,
      status: "sent",
      message: "Request sent.",
    });
    wrap(<CircleSearch />);
    type("bob");
    await screen.findByText("Bob");
    await submit(screen.getByRole("button", { name: "Add Bob as a friend" }));
    expect(await screen.findByText("Request sent")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Cancel request to Bob" }),
    ).toBeTruthy();
  });

  it("shows Accept when they already asked you, and opens a profile for someone in your Circle", async () => {
    found([
      person("received"),
      person("accepted", { id: "f9", displayName: "Fran", username: "fran" }),
    ]);
    wrap(<CircleSearch />);
    type("fr");
    expect(await screen.findByText("They asked you")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accept Bob" })).toBeTruthy();
    const link = screen.getByRole("link", { name: /Fran/ });
    expect(link.getAttribute("href")).toBe("/people/f9");
    expect(link.textContent).toContain("In your Circle");
    expect(
      screen.queryByRole("button", { name: "Add Fran as a friend" }),
    ).toBeNull();
  });

  it("says no one was found and offers Invite by email (spec 0020 AC-1)", async () => {
    found([]);
    wrap(<CircleSearch />);
    type("zz");
    expect(
      await screen.findByText(/No one found with that username/),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Their email address")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Invite by email" }));
    expect(screen.getByLabelText("Their email address")).toBeTruthy();
  });

  it("asks you to slow down when the limit is hit", async () => {
    found([], 429);
    wrap(<CircleSearch />);
    type("bo");
    expect(
      await screen.findByText("Slow down a little and try again soon."),
    ).toBeTruthy();
  });

  it("says so when the search fails, and keeps what you typed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    wrap(<CircleSearch />);
    type("bo");
    expect(
      await screen.findByText("Could not search. Try again."),
    ).toBeTruthy();
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe(
      "bo",
    );
  });
});

describe("A friend profile menu (spec 0016 AC-12)", () => {
  const ann = { id: "f1", displayName: "Ann" };

  it("offers only Remove from Circle: friend reset is gone (spec 0017 AC-12)", () => {
    wrap(<FriendActions friend={ann} />);
    expect(screen.queryByText(/Help them back in/)).toBeNull();
    expect(screen.queryByText(/reset link/i)).toBeNull();
    expect(menuItem("Ann", "Remove from Circle")).toBeTruthy();
  });

  it("asks first, with the promised wording, and cancelling changes nothing", () => {
    wrap(<FriendActions friend={ann} />);
    fireEvent.click(menuItem("Ann", "Remove from Circle"));
    const dialog = document.querySelector("dialog")!;
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.textContent).toContain(
      "Remove Ann from your Circle? Moments you shared stay as they are.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(dialog.hasAttribute("open")).toBe(false);
    expect(actions.unfriendAction).not.toHaveBeenCalled();
  });

  it("removes only after confirming, then goes to the Circle page", async () => {
    actions.unfriendAction.mockResolvedValue({
      ok: true,
      status: "none",
      message: "Removed from your Circle.",
    });
    wrap(<FriendActions friend={ann} />);
    fireEvent.click(menuItem("Ann", "Remove from Circle"));
    const dialog = document.querySelector("dialog")!;
    await act(async () => {
      fireEvent.submit(dialog.querySelector("form")!);
    });
    expect(actions.unfriendAction).toHaveBeenCalledTimes(1);
    expect(
      (actions.unfriendAction.mock.calls[0][1] as FormData).get("personId"),
    ).toBe("f1");
    await waitFor(() => expect(dialog.hasAttribute("open")).toBe(false));
    expect(push).toHaveBeenCalledWith("/circle");
  });

  it("keeps the dialog open and shows the failure inside it", async () => {
    actions.unfriendAction.mockResolvedValue({
      message: "Something went wrong. Please try again.",
    });
    wrap(<FriendActions friend={ann} />);
    fireEvent.click(menuItem("Ann", "Remove from Circle"));
    const dialog = document.querySelector("dialog")!;
    await act(async () => {
      fireEvent.submit(dialog.querySelector("form")!);
    });
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.textContent).toContain("Something went wrong");
    expect(push).not.toHaveBeenCalled();
  });
});

describe("Friend requests (AC-5, AC-11)", () => {
  it("refreshes the lists when a request answer comes back stale", async () => {
    actions.respondRequestAction.mockResolvedValue({
      message: "That has already changed. Refreshing.",
      stale: true,
    });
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
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(
      <OneTimeLink
        name="x"
        label="Link"
        link="https://moments.test/a"
        intro="Hi"
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    });
    expect(writeText).toHaveBeenCalledWith("https://moments.test/a");
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("hides Share where the browser has no share sheet", () => {
    render(
      <OneTimeLink
        name="x"
        label="Link"
        link="https://moments.test/a"
        intro="Hi"
        shareTitle="Join me on Moments"
      />,
    );
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
  });

  it("shows Share where it exists and shares the title and the link", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", {
      value: share,
      configurable: true,
    });
    render(
      <OneTimeLink
        name="x"
        label="Link"
        link="https://moments.test/a"
        intro="Hi"
        shareTitle="Join me on Moments"
      />,
    );
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Share" }));
    });
    expect(share).toHaveBeenCalledWith({
      title: "Join me on Moments",
      text: "https://moments.test/a",
    });
  });

  it("shows no Share button for a link without a share title (a reset link)", () => {
    Object.defineProperty(navigator, "share", {
      value: vi.fn(),
      configurable: true,
    });
    render(
      <OneTimeLink
        name="x"
        label="Link"
        link="https://moments.test/a"
        intro="Hi"
      />,
    );
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
  });
});

describe("Invite someone (AC-6, AC-7)", () => {
  it("shows the new link once, can dismiss it, and a second link replaces the first", async () => {
    actions.createInviteAction
      .mockResolvedValueOnce({
        ok: true,
        link: "https://moments.test/sign-up?invite=one",
        expiresAt: "2030-01-01T00:00:00.000Z",
      })
      .mockResolvedValueOnce({
        ok: true,
        link: "https://moments.test/sign-up?invite=two",
        expiresAt: "2030-01-01T00:00:00.000Z",
      });
    wrap(<CreateInvite />);

    await submit(screen.getByRole("button", { name: "Make an invite link" }));
    expect(
      ((await screen.findByLabelText("Your invite link")) as HTMLInputElement)
        .value,
    ).toContain("invite=one");

    await submit(screen.getByRole("button", { name: "Make an invite link" }));
    await waitFor(() =>
      expect(
        (screen.getByLabelText("Your invite link") as HTMLInputElement).value,
      ).toContain("invite=two"),
    );
    expect(screen.getAllByLabelText("Your invite link")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByLabelText("Your invite link")).toBeNull();
  });

  it("sends an invite by email and says where it went (spec 0020 AC-2, AC-3)", async () => {
    actions.sendInviteEmailAction.mockResolvedValue({
      ok: true,
      message: "Invite sent to pal@example.com.",
      sentTo: "pal@example.com",
      expiresAt: "2030-01-08T00:00:00.000Z",
    });
    wrap(<InviteByEmail />);
    fireEvent.change(screen.getByLabelText("Their email address"), { target: { value: "pal@example.com" } });
    await submit(screen.getByRole("button", { name: "Send invite" }));

    expect(await screen.findByText(/Invite sent to pal@example.com/)).toBeTruthy();
    const form = actions.sendInviteEmailAction.mock.calls[0][1] as FormData;
    expect(form.get("email")).toBe("pal@example.com");
  });

  it("offers Add as friend, not an invite, when the address already has an account (AC-10)", async () => {
    actions.sendInviteEmailAction.mockResolvedValue({
      message: "They already have a Moments account.",
      hasAccount: true,
      values: { email: "friend@example.com" },
    });
    actions.addFriendByEmailAction.mockResolvedValue({ ok: true, status: "sent", message: "Request sent." });
    wrap(<InviteByEmail />);
    fireEvent.change(screen.getByLabelText("Their email address"), { target: { value: "friend@example.com" } });
    await submit(screen.getByRole("button", { name: "Send invite" }));

    expect(await screen.findByText("They already have a Moments account.")).toBeTruthy();
    await submit(screen.getByRole("button", { name: "Add as friend" }));
    expect(await screen.findByText("Request sent.")).toBeTruthy();
    const form = actions.addFriendByEmailAction.mock.calls[0][1] as FormData;
    expect(form.get("email")).toBe("friend@example.com");
    // Never the person's name or username on screen.
    expect(screen.queryByText(/@/)).toBeNull();
  });

  it("shows a refusal such as the daily limit inside the form (AC-11)", async () => {
    actions.sendInviteEmailAction.mockResolvedValue({
      message: "You have reached today's limit of invite emails. Please try again tomorrow.",
      values: { email: "pal@example.com" },
    });
    wrap(<InviteByEmail />);
    fireEvent.change(screen.getByLabelText("Their email address"), { target: { value: "pal@example.com" } });
    await submit(screen.getByRole("button", { name: "Send invite" }));
    expect((await screen.findByText(/today's limit/)).closest("[role=alert]")).not.toBeNull();
  });

  it("lists an emailed invite with its address, Resend and Cancel, and Try again when it was not sent (AC-14)", () => {
    wrap(
      <ul>
        <InviteRow
          invite={{ id: "e1", createdAt: "2030-01-01T00:00:00.000Z", expiresAt: "2030-01-08T00:00:00.000Z", email: "pal@example.com", sent: true }}
        />
        <InviteRow
          invite={{ id: "e2", createdAt: "2030-01-01T00:00:00.000Z", expiresAt: "2030-01-08T00:00:00.000Z", email: "oops@example.com", sent: false }}
        />
      </ul>,
    );
    expect(screen.getByText("pal@example.com")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resend this invite" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try sending this invite again" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Cancel this invite" })).toHaveLength(2);
  });

  it("shows the limit message", async () => {
    actions.createInviteAction.mockResolvedValue({
      message: "You already have 5 open invite links. Cancel one first.",
    });
    wrap(<CreateInvite />);
    await submit(screen.getByRole("button", { name: "Make an invite link" }));
    expect(
      (await screen.findByText(/Cancel one first/)).closest("[role=alert]"),
    ).not.toBeNull();
  });

  it("lists dates and Cancel for an open link, and never a link or token", () => {
    const { container } = wrap(
      <ul>
        <InviteRow
          invite={{
            id: "i1",
            createdAt: "2030-01-01T00:00:00.000Z",
            expiresAt: "2030-01-08T00:00:00.000Z",
          }}
        />
      </ul>,
    );
    expect(container.textContent).toContain("Made");
    expect(container.textContent).toContain("Works until");
    expect(
      screen.getByRole("button", { name: "Cancel this invite link" }),
    ).toBeTruthy();
    expect(
      container.querySelector("input[type=text], input[readonly]"),
    ).toBeNull();
    expect(container.innerHTML).not.toContain("invite=");
  });
});

describe("Signed in invite landing (AC-8)", () => {
  const inviter = { id: "i1", displayName: "Ivy" };
  const landing = (initial: Parameters<typeof InviteLanding>[0]["initial"]) =>
    wrap(<InviteLanding inviter={inviter} initial={initial} />);

  it("offers Send request to someone new and updates after sending", async () => {
    actions.sendRequestAction.mockResolvedValue({
      ok: true,
      status: "sent",
      message: "Request sent.",
    });
    landing("none");
    await submit(screen.getByRole("button", { name: "Send request" }));
    expect(await screen.findByText("Request already sent.")).toBeTruthy();
  });

  it("offers Accept when they already asked you", async () => {
    actions.respondRequestAction.mockResolvedValue({
      ok: true,
      status: "accepted",
      message: "Request accepted.",
    });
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
