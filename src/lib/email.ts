import "server-only";
import { render } from "@react-email/components";
import nodemailer, { type Transporter } from "nodemailer";
import { Resend } from "resend";
import { LinkEmail, type LinkEmailProps } from "@/emails/link-email";

// Sending mail, server side only (spec 0003). Gmail for now, Resend for later (see `gmailIsConfigured`). Nothing here logs an address, a token or a body.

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
let gmail: Transporter | undefined;

type Rendered = { to: string; subject: string; html: string; text: string };

/**
 * Which service sends mail. Gmail is used when `GMAIL_USER` and `GMAIL_APP_PASSWORD` are both set (a spare
 * account for testing, no domain needed). Otherwise Resend is used, which is the long term choice (spec 0003)
 * once a sending domain is verified. Remove the two Gmail variables to switch back; no code change.
 */
function gmailIsConfigured(): boolean {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

async function sendWithGmail({ to, subject, html, text }: Rendered): Promise<void> {
  const user = process.env.GMAIL_USER!;
  gmail ??= nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass: process.env.GMAIL_APP_PASSWORD! },
  });
  try {
    // Gmail always sends as the signed in account, so the sender is that address.
    await gmail.sendMail({ from: `Moments <${user}>`, to, subject, html, text });
  } catch (error) {
    // Never log the address, the body or the password: only the kind of failure.
    const code = (error as { code?: string })?.code;
    console.error(code === "EAUTH" ? "[auth] email not sent: gmail login refused" : "[auth] email not sent: gmail request failed");
    throw new EmailSendError("FAILED");
  }
}

async function sendWithResend({ to, subject, html, text }: Rendered): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    console.error("[auth] email not configured: RESEND_API_KEY or EMAIL_FROM is missing");
    throw new EmailSendError("FAILED");
  }
  client ??= new Resend(apiKey);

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

async function send(to: string, subject: string, props: LinkEmailProps): Promise<void> {
  const element = LinkEmail(props);
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  const mail = { to, subject, html, text };
  return gmailIsConfigured() ? sendWithGmail(mail) : sendWithResend(mail);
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
