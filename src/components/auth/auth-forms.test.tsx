// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Spec 0017 AC-1, AC-2, AC-4, AC-6, AC-7, AC-8. The Server Actions are replaced; their rules are tested in
// src/lib/data/email-required.test.ts.

const actions = vi.hoisted(() => ({
  changePasswordAction: vi.fn(),
  changePendingEmailAction: vi.fn(),
  requestEmailAction: vi.fn(),
  requestResetAction: vi.fn(),
  resendVerificationAction: vi.fn(),
  resetPasswordAction: vi.fn(),
  signIn: vi.fn(),
  signOutOthers: vi.fn(),
  signUp: vi.fn(),
  verifyEmailAction: vi.fn(),
}));
vi.mock("@/app/actions/auth", () => actions);

import { SignInForm, SignUpForm } from "./forms";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const submit = async (container: HTMLElement) => {
  await act(async () => {
    fireEvent.submit(container.querySelector("form")!);
  });
};

describe("sign up form (AC-1, AC-2, AC-8)", () => {
  it("asks for an email, as a required email field", () => {
    render(<SignUpForm />);
    const field = screen.getByLabelText(/^Email/) as HTMLInputElement;
    expect(field.type).toBe("email");
    expect(field.required).toBe(true);
    expect(field.autocomplete).toBe("email");
  });

  it("shows Check your email with the address, and no sign in, after a good sign up", async () => {
    actions.signUp.mockResolvedValue({ ok: true, sentTo: "sam@example.com", message: "Check your email" });
    const { container } = render(<SignUpForm />);
    await submit(container);
    expect(await screen.findByText("Verify your email", { selector: "h1" })).toBeTruthy();
    expect(screen.getByText(/sam@example\.com/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to sign in" })).toBeTruthy();
    expect(container.querySelector("form")).toBeNull();
  });

  it("shows the field message under the email when it is not valid", async () => {
    actions.signUp.mockResolvedValue({ errors: { email: "Enter a valid email address." }, values: { email: "nope" } });
    const { container } = render(<SignUpForm />);
    await submit(container);
    expect(await screen.findByText("Enter a valid email address.")).toBeTruthy();
    expect((screen.getByLabelText(/^Email/) as HTMLInputElement).value).toBe("nope");
  });

  it("shows the pending panel, not a plain error, when the mail could not be sent", async () => {
    actions.signUp.mockResolvedValue({
      pending: { username: "sam", maskedEmail: "s***@example.com" },
      message: "We could not send the email, try again.",
    });
    const { container } = render(<SignUpForm />);
    await submit(container);
    expect(await screen.findByText("Confirm your email first")).toBeTruthy();
    expect(screen.getByText("We could not send the email, try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send a new link" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use a different address" })).toBeTruthy();
  });
});

describe("sign in with an unconfirmed email (AC-4, AC-6, AC-7)", () => {
  const pending = { pending: { username: "sam", maskedEmail: "s***@example.com" }, values: { username: "sam" } };

  it("shows the hidden address with both ways forward", async () => {
    actions.signIn.mockResolvedValue(pending);
    const { container } = render(<SignInForm />);
    await submit(container);
    expect(await screen.findByText("Confirm your email first")).toBeTruthy();
    expect(screen.getByText(/s\*\*\*@example\.com/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send a new link" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use a different address" })).toBeTruthy();
  });

  it("sends a new link for the typed username, and shows the same reply", async () => {
    actions.signIn.mockResolvedValue(pending);
    actions.resendVerificationAction.mockResolvedValue({ ok: true, message: "If that account is waiting for confirmation, a new link is on its way." });
    const { container } = render(<SignInForm />);
    await submit(container);
    await screen.findByText("Confirm your email first");

    const resend = screen.getByRole("button", { name: "Send a new link" }).closest("form")!;
    expect((resend.querySelector('input[name="username"]') as HTMLInputElement).value).toBe("sam");
    await act(async () => {
      fireEvent.submit(resend);
    });
    await waitFor(() => expect(actions.resendVerificationAction).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/a new link is on its way/)).toBeTruthy();
  });

  it("opens a form for a different address that needs the password, and Cancel closes it", async () => {
    actions.signIn.mockResolvedValue(pending);
    const { container } = render(<SignInForm />);
    await submit(container);
    await screen.findByText("Confirm your email first");

    fireEvent.click(screen.getByRole("button", { name: "Use a different address" }));
    expect((screen.getByLabelText(/New email address/) as HTMLInputElement).type).toBe("email");
    expect((screen.getByLabelText(/^Password/) as HTMLInputElement).type).toBe("password");
    expect(actions.changePendingEmailAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText(/New email address/)).toBeNull();
    expect(screen.getByRole("button", { name: "Use a different address" })).toBeTruthy();
  });

  it("confirms the new address was mailed", async () => {
    actions.signIn.mockResolvedValue(pending);
    actions.changePendingEmailAction.mockResolvedValue({ ok: true, sentTo: "right@example.com", message: "Check your email" });
    const { container } = render(<SignInForm />);
    await submit(container);
    await screen.findByText("Confirm your email first");
    fireEvent.click(screen.getByRole("button", { name: "Use a different address" }));

    const form = screen.getByLabelText(/New email address/).closest("form")!;
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(await screen.findByText(/right@example\.com/)).toBeTruthy();
  });

  it("keeps showing the normal form for a wrong password", async () => {
    actions.signIn.mockResolvedValue({ message: "That username and password do not match.", values: { username: "sam" } });
    const { container } = render(<SignInForm />);
    await submit(container);
    expect(await screen.findByText("That username and password do not match.")).toBeTruthy();
    expect(screen.queryByText("Confirm your email first")).toBeNull();
  });
});
