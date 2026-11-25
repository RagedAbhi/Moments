// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0020 AC-4, AC-10: the "Invite by email" row in the New Moment people picker. The Server Actions are replaced.

const actions = vi.hoisted(() => ({
  lookupPersonAction: vi.fn(),
  sendRequestAction: vi.fn(),
  respondRequestAction: vi.fn(),
  checkInviteEmailAction: vi.fn(),
  addFriendByEmailAction: vi.fn(),
}));
vi.mock("@/app/actions/circle", () => actions);

import { PeoplePicker, type Chosen } from "./people-picker";

const me = { id: "me", displayName: "Me" };

function Harness({ onSubmit = () => {} }: { onSubmit?: () => void }) {
  const [people, setPeople] = useState<Chosen[]>([]);
  const [invitees, setInvitees] = useState<string[]>([]);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <PeoplePicker me={me} friends={[]} value={people} onChange={setPeople} invitees={invitees} onInviteesChange={setInvitees} />
    </form>
  );
}

beforeEach(() => {
  for (const fn of Object.values(actions)) fn.mockReset();
});
afterEach(cleanup);

const searchBox = () => screen.getByLabelText(/Search your friends/);
const search = (text: string) => fireEvent.change(searchBox(), { target: { value: text } });
const emailBox = () => screen.getByLabelText(/Their email address/) as HTMLInputElement;

describe("PeoplePicker invite by email", () => {
  it("offers the invite when no friend matches, and keeps an address typed into the search", () => {
    render(<Harness />);
    search("pal@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Not on Moments yet? Invite them by email" }));
    expect(emailBox().value).toBe("pal@example.com");
  });

  it("asks the server, then adds a chip that says the invite goes out when you share", async () => {
    actions.checkInviteEmailAction.mockResolvedValue({ email: "pal@example.com", state: "ok" });
    render(<Harness />);
    search("pal@example.com");
    fireEvent.click(screen.getByRole("button", { name: /Invite them by email/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });

    expect(actions.checkInviteEmailAction).toHaveBeenCalledWith("pal@example.com");
    expect(screen.getByText("pal@example.com")).toBeTruthy();
    expect(screen.getByText("Invite sent when you share")).toBeTruthy();
    expect(screen.getByText("Invite emails go out when you share.")).toBeTruthy();
    // The box closes and the search is cleared, ready for the next person.
    expect(screen.queryByLabelText(/Their email address/)).toBeNull();
    expect((searchBox() as HTMLInputElement).value).toBe("");
  });

  it("removes an invitee chip", async () => {
    actions.checkInviteEmailAction.mockResolvedValue({ email: "pal@example.com", state: "ok" });
    render(<Harness />);
    search("a@b.co");
    fireEvent.click(screen.getByRole("button", { name: /Invite them by email/ }));
    fireEvent.change(emailBox(), { target: { value: "Pal@Example.com" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Remove the invite to pal@example.com" }));
    expect(screen.queryByText("Invite sent when you share")).toBeNull();
  });

  it("does not submit the Moment when Enter is pressed in the email box, and adds the address instead", async () => {
    actions.checkInviteEmailAction.mockResolvedValue({ email: "pal@example.com", state: "ok" });
    const submit = vi.fn();
    render(<Harness onSubmit={submit} />);
    search("pal@example.com");
    fireEvent.click(screen.getByRole("button", { name: /Invite them by email/ }));
    await act(async () => {
      fireEvent.keyDown(emailBox(), { key: "Enter" });
    });
    expect(submit).not.toHaveBeenCalled();
    expect(actions.checkInviteEmailAction).toHaveBeenCalledTimes(1);
  });

  it("says they already have an account, adds no chip, and offers Add as friend", async () => {
    actions.checkInviteEmailAction.mockResolvedValue({ email: "friend@example.com", state: "exists" });
    actions.addFriendByEmailAction.mockResolvedValue({ ok: true, status: "sent", message: "Request sent." });
    render(<Harness />);
    search("friend@example.com");
    fireEvent.click(screen.getByRole("button", { name: /Invite them by email/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });

    expect(screen.getByText("They already have a Moments account.")).toBeTruthy();
    expect(screen.queryByText("Invite sent when you share")).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add as friend" }));
    });
    const form = actions.addFriendByEmailAction.mock.calls[0][1] as FormData;
    expect(form.get("email")).toBe("friend@example.com");
    expect(screen.getByText("Request sent.")).toBeTruthy();
  });

  it("shows the reason for a refusal, and adds no chip", async () => {
    for (const [state, text] of [
      ["sent_today", "You already sent an invite to that address today."],
      ["throttled", "You have reached today's limit of invite emails. Please try again tomorrow."],
      ["invalid", "Enter a valid email address."],
    ] as const) {
      actions.checkInviteEmailAction.mockResolvedValueOnce({ email: "x@example.com", state });
      const { unmount } = render(<Harness />);
      search("x@example.com");
      fireEvent.click(screen.getByRole("button", { name: /Invite them by email/ }));
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Add" }));
      });
      expect(screen.getByText(text)).toBeTruthy();
      expect(screen.queryByText("Invite sent when you share")).toBeNull();
      unmount();
    }
  });

  it("does not add the same address twice", async () => {
    actions.checkInviteEmailAction.mockResolvedValue({ email: "pal@example.com", state: "ok" });
    render(<Harness />);
    for (let i = 0; i < 2; i += 1) {
      search("pal@example.com");
      const open = screen.queryByRole("button", { name: /Invite them by email/ });
      if (open) fireEvent.click(open);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Add" }));
      });
    }
    expect(screen.getAllByText("pal@example.com")).toHaveLength(1);
    expect(actions.checkInviteEmailAction).toHaveBeenCalledTimes(1);
  });
});
