// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";

// Spec 0020 AC-1: the Search sheet offers "Invite by email" when a search finds nothing.

const actions = vi.hoisted(() => ({
  sendInviteEmailAction: vi.fn(),
  addFriendByEmailAction: vi.fn(),
  resendInviteEmailAction: vi.fn(),
  sendRequestAction: vi.fn(),
  cancelRequestAction: vi.fn(),
  respondRequestAction: vi.fn(),
}));
vi.mock("@/app/actions/circle", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), back: vi.fn() }) }));

import { SearchScreen } from "./search-screen";

const wrap = (node: ReactNode) => render(<ToastProvider>{node}</ToastProvider>);

function answer(data: { moments: unknown[]; places: unknown[]; people: unknown[] }) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => data }));
}

beforeEach(() => {
  window.localStorage.clear();
  for (const fn of Object.values(actions)) fn.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const type = (text: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value: text } });

describe("SearchScreen with no results", () => {
  it("offers Invite by email, and opens the address box", async () => {
    answer({ moments: [], places: [], people: [] });
    wrap(<SearchScreen viewerId="u1" />);
    type("abhi");

    expect(await screen.findByText(/Nothing matches/)).toBeTruthy();
    expect(screen.queryByLabelText("Their email address")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Invite them by email/ }));
    expect(screen.getByLabelText("Their email address")).toBeTruthy();
  });

  it("sends the invite from here", async () => {
    answer({ moments: [], places: [], people: [] });
    actions.sendInviteEmailAction.mockResolvedValue({ ok: true, message: "Invite sent to pal@example.com.", sentTo: "pal@example.com" });
    wrap(<SearchScreen viewerId="u1" />);
    type("abhi");
    await screen.findByText(/Nothing matches/);
    fireEvent.click(screen.getByRole("button", { name: /Invite them by email/ }));
    fireEvent.change(screen.getByLabelText("Their email address"), { target: { value: "pal@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send invite" }));
    expect(await screen.findByText(/Invite sent to pal@example.com/)).toBeTruthy();
  });

  it("closes the box when the search changes", async () => {
    answer({ moments: [], places: [], people: [] });
    wrap(<SearchScreen viewerId="u1" />);
    type("abhi");
    await screen.findByText(/Nothing matches/);
    fireEvent.click(screen.getByRole("button", { name: /Invite them by email/ }));
    type("abhis");
    expect(await screen.findByText(/Nothing matches “abhis”/)).toBeTruthy();
    expect(screen.queryByLabelText("Their email address")).toBeNull();
    expect(screen.getByRole("button", { name: /Invite them by email/ })).toBeTruthy();
  });

  it("shows a person who is not a friend with Add as friend, not a link to a page that would not open", async () => {
    answer({ moments: [], places: [], people: [{ id: "p2", displayName: "Raged", username: "ragedabhi", status: "none" }] });
    actions.sendRequestAction.mockResolvedValue({ ok: true, status: "sent", message: "Request sent." });
    wrap(<SearchScreen viewerId="u1" />);
    type("abhi");
    expect(await screen.findByText("@ragedabhi")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Raged/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add Raged as a friend" }));
    await vi.waitFor(() => expect(actions.sendRequestAction).toHaveBeenCalledTimes(1));
    const form = actions.sendRequestAction.mock.calls[0][1] as FormData;
    expect(form.get("personId")).toBe("p2");
  });

  it("keeps a friend as a link to their profile", async () => {
    answer({ moments: [], places: [], people: [{ id: "p1", displayName: "Abhi", username: "abhi", status: "accepted" }] });
    wrap(<SearchScreen viewerId="u1" />);
    type("abhi");
    const link = await screen.findByRole("link", { name: /Abhi/ });
    expect(link.getAttribute("href")).toBe("/people/p1");
  });

  it("still offers it when something matched, because the match may not be who was meant", async () => {
    answer({ moments: [], places: [], people: [{ id: "p1", displayName: "Abhi", username: "abhi", status: "accepted" }] });
    wrap(<SearchScreen viewerId="u1" />);
    type("abhi");
    expect(await screen.findByText("Abhi")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Not who you were looking for? Invite them by email" }));
    expect(screen.getByLabelText("Their email address")).toBeTruthy();
  });

  it("does not offer it before the results have arrived, or when the search failed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
    wrap(<SearchScreen viewerId="u1" />);
    type("abhi");
    expect((await screen.findAllByText(/Could not search/i)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Invite them by email/ })).toBeNull();
  });
});
