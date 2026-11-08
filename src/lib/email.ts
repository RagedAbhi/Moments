import "server-only";
import { render } from "@react-email/components";
import { Resend } from "resend";
import { LinkEmail, type LinkEmailProps } from "@/emails/link-email";

// Sending mail with Resend, server side only (spec 0003). Nothing here logs an address, a token or a body.

export type EmailFailure = "NO_DOMAIN" | "FAILED";

export class EmailSendError extends Error {
  readonly reason: EmailFailure;
  constructor(reason: EmailFailure) {
    super(reason);
    this.name = "EmailSendError";
    this.reason = reason;
  }
}

function appUrl(): string {
  const url = process.env.APP_URL;
  if (!url) throw new Error("APP_URL is not set. See .env.example.");
  return url.replace(/\/+$/, "");
}

/** The link base always comes from `APP_URL`, never from the request. */
export const verifyLink = (token: string) => `${appUrl()}/verify-email/${token}`;
/** The one time Circle link. Built from `APP_URL` like the others (spec 0005). */
export const inviteLink = (token: string) => `${appUrl()}/sign-up?invite=${token}`;
export const resetLink = (token: string) => `${appUrl()}/reset/${token}`;

let client: Resend | undefined;

async function send(to: string, subject: string, props: LinkEmailProps): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    console.error("[auth] email not configured: RESEND_API_KEY or EMAIL_FROM is missing");
    throw new EmailSendError("FAILED");
  }
  client ??= new Resend(apiKey);

  const element = LinkEmail(props);
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);

  try {
    const { error } = await client.emails.send({ from, to, subject, html, text });
    if (error) {
      // Resend's shared test sender only delivers to the account owner's own address.
      const noDomain = /testing emails|verify a domain|own email address/i.test(error.message ?? "");
      console.error(noDomain ? "[auth] email not sent: no sending domain" : `[auth] email not sent: ${error.name}`);
      throw new EmailSendError(noDomain ? "NO_DOMAIN" : "FAILED");
    }
  } catch (error) {
    if (error instanceof EmailSendError) throw error;
    console.error("[auth] email not sent: request failed");
    throw new EmailSendError("FAILED");
  }
}

export function sendVerifyEmail(to: string, token: string): Promise<void> {
  return send(to, "Confirm your email for Moments", {
    preview: "Confirm this address for your Moments account",
    heading: "Confirm your email",
    intro: "Open the link below and press Confirm to add this address to your Moments account. The link works for 24 hours.",
    buttonLabel: "Open the link",
    url: verifyLink(token),
    footnote: "If you did not ask for this, you can ignore this email.",
  });
}

export function sendResetEmail(to: string, token: string): Promise<void> {
  return send(to, "Reset your Moments password", {
    preview: "Choose a new password for Moments",
    heading: "Reset your password",
    intro: "Open the link below to choose a new password. The link works once and for 1 hour.",
    buttonLabel: "Choose a new password",
    url: resetLink(token),
    footnote: "If you did not ask for this, you can ignore this email. Your password has not changed.",
  });
}
