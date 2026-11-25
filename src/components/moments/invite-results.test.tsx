// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";

// Spec 0020 AC-12: what the person sees after sharing a Moment when some invites could not be sent.

const actions = vi.hoisted(() => ({ resendInviteEmailAction: vi.fn() }));
vi.mock("@/app/actions/circle", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import { InviteResults } from "./invite-results";

const wrap = (node: ReactNode) => render(<ToastProvider>{node}</ToastProvider>);

beforeEach(() => actions.resendInviteEmailAction.mockReset());
afterEach(cleanup);

describe("InviteResults", () => {
  it("says the Moment is shared, and names each address that was or was not sent", () => {
    wrap(
      <InviteResults
        onDone={() => {}}
        results={[
          { status: "sent", email: "ok@example.com", inviteId: "i1", expiresAt: "" },
          { status: "failed", email: "bad@example.com", inviteId: "i2" },
          { status: "exists", email: "has@example.com" },
          { status: "already_sent", email: "again@example.com" },
        ]}
      />,
    );
    expect(screen.getByText("Your Moment is shared.")).toBeTruthy();
    expect(screen.getByText("Invite sent.")).toBeTruthy();
    expect(screen.getByText("We could not send the invite to bad@example.com.")).toBeTruthy();
    expect(screen.getByText("They already have a Moments account.")).toBeTruthy();
    expect(screen.getByText("You already sent an invite to that address today.")).toBeTruthy();
    // Only the failed one can be tried again.
    expect(screen.getAllByRole("button", { name: "Try again" })).toHaveLength(1);
  });

  it("Try again makes a new invite for that invite id and then says it was sent", async () => {
    actions.resendInviteEmailAction.mockResolvedValue({ ok: true, message: "Invite sent to bad@example.com.", sentTo: "bad@example.com" });
    wrap(<InviteResults onDone={() => {}} results={[{ status: "failed", email: "bad@example.com", inviteId: "i2" }]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    const form = actions.resendInviteEmailAction.mock.calls[0][1] as FormData;
    expect(form.get("inviteId")).toBe("i2");
    expect(await screen.findByText("Invite sent.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("shows why Try again failed, and keeps the button", async () => {
    actions.resendInviteEmailAction.mockResolvedValue({ message: "We could not send the invite. Please try again." });
    wrap(<InviteResults onDone={() => {}} results={[{ status: "failed", email: "bad@example.com", inviteId: "i2" }]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(await screen.findByText("We could not send the invite. Please try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("Done carries on to the Moment", () => {
    const done = vi.fn();
    wrap(<InviteResults onDone={done} results={[{ status: "failed", email: "bad@example.com" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(done).toHaveBeenCalledTimes(1);
  });
});
