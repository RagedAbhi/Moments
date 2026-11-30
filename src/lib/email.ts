import "server-only";
import { render } from "@react-email/components";
import nodemailer, { type Transporter } from "nodemailer";
import { Resend } from "resend";
import { LIFETIME } from "@/lib/data/rules";
import { AdminCodeEmail } from "@/emails/admin-code-email";
import { INVITE_PHOTO_CID, InviteEmail } from "@/emails/invite-email";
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
export const verifyLink = (token: string) =>
  `${appUrl()}/verify-email/${token}`;
/** The one time Circle link. Built from `APP_URL` like the others (spec 0005). */
export const inviteLink = (token: string) =>
  `${appUrl()}/sign-up?invite=${token}`;
export const resetLink = (token: string) => `${appUrl()}/reset/${token}`;

let client: Resend | undefined;
let gmail: Transporter | undefined;

/** A picture shown inside the mail (spec 0020), referred to in the HTML as `cid:<cid>`. */
type InlineImage = {
  filename: string;
  content: Buffer;
  contentType: string;
  cid: string;
};

type Rendered = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Shown as the sender's name; the address always stays the app's own. */
  fromName?: string;
  images?: InlineImage[];
};

/** Takes a name out of anything that could break a header or a quoted name: angle brackets, quotes, slashes, control characters. */
export function cleanName(input: string, max = 60): string {
  return input
    .replace(/[<>"\\\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** `"Name via Moments" <address>`: the sender for an invite, or plain `Moments` when the name is empty. */
function sender(address: string, fromName?: string): string {
  const name = fromName ? cleanName(fromName) : "";
  return name ? `"${name} via Moments" <${address}>` : `Moments <${address}>`;
}

/** The address out of `Name <address>` or a bare address, so a configured display name is not repeated. */
function addressOf(from: string): string {
  const match = from.match(/<([^>]+)>/);
  return (match ? match[1] : from).trim();
}

/**
 * Which service sends mail. Gmail is used when `GMAIL_USER` and `GMAIL_APP_PASSWORD` are both set (a spare
 * account for testing, no domain needed). Otherwise Resend is used, which is the long term choice (spec 0003)
 * once a sending domain is verified. Remove the two Gmail variables to switch back; no code change.
 */
function gmailIsConfigured(): boolean {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

async function sendWithGmail({
  to,
  subject,
  html,
  text,
  fromName,
  images,
}: Rendered): Promise<void> {
  const user = process.env.GMAIL_USER!;
  gmail ??= nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass: process.env.GMAIL_APP_PASSWORD! },
  });
  try {
    // Gmail always sends as the signed in account, so the sender is that address.
    await gmail.sendMail({
      from: sender(user, fromName),
      to,
      subject,
      html,
      text,
      attachments: images?.map((i) => ({
        filename: i.filename,
        content: i.content,
        contentType: i.contentType,
        cid: i.cid,
      })),
    });
  } catch (error) {
    // Never log the address, the body or the password: only the kind of failure.
    const code = (error as { code?: string })?.code;
    console.error(
      code === "EAUTH"
        ? "[auth] email not sent: gmail login refused"
        : "[auth] email not sent: gmail request failed",
    );
    throw new EmailSendError("FAILED");
  }
}

async function sendWithResend({
  to,
  subject,
  html,
  text,
  fromName,
  images,
}: Rendered): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    console.error(
      "[auth] email not configured: RESEND_API_KEY or EMAIL_FROM is missing",
    );
    throw new EmailSendError("FAILED");
  }
  client ??= new Resend(apiKey);

  try {
    const { error } = await client.emails.send({
      from: fromName ? sender(addressOf(from), fromName) : from,
      to,
      subject,
      html,
      text,
      attachments: images?.map((i) => ({
        filename: i.filename,
        content: i.content,
        contentType: i.contentType,
        contentId: i.cid,
      })),
    });
    if (error) {
      // Resend's shared test sender only delivers to the account owner's own address.
      const noDomain = /testing emails|verify a domain|own email address/i.test(
        error.message ?? "",
      );
      console.error(
        noDomain
          ? "[auth] email not sent: no sending domain"
          : `[auth] email not sent: ${error.name}`,
      );
      throw new EmailSendError(noDomain ? "NO_DOMAIN" : "FAILED");
    }
  } catch (error) {
    if (error instanceof EmailSendError) throw error;
    console.error("[auth] email not sent: request failed");
    throw new EmailSendError("FAILED");
  }
}

async function send(
  to: string,
  subject: string,
  props: LinkEmailProps,
): Promise<void> {
  const element = LinkEmail(props);
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);
  const mail = { to, subject, html, text };
  return gmailIsConfigured() ? sendWithGmail(mail) : sendWithResend(mail);
}

export type InviteMail = {
  to: string;
  /** The raw token for the link. Never stored or logged. */
  token: string;
  /** The inviter's display name. */
  inviterName: string;
  /** The Moment's date as the app writes it. Set only for the version built around a Moment. */
  momentDate?: string;
  /** The blurred picture, a JPEG. Left out when there is none. */
  photo?: Buffer;
};

/**
 * Spec 0020 AC-2, AC-5, AC-6, AC-7, AC-13. The invite email. The inviter's name is cleaned before it goes into
 * the subject or the sender, and React Email escapes it in the body. Nothing here logs the address, link or body.
 */
export async function sendInviteEmail({
  to,
  token,
  inviterName,
  momentDate,
  photo,
}: InviteMail): Promise<void> {
  const name = cleanName(inviterName) || "Someone";
  const first = name.split(" ")[0] || name;
  const element = InviteEmail({
    inviterName: name,
    inviterFirstName: first,
    momentDate,
    withPhoto: Boolean(photo),
    url: inviteLink(token),
    days: Math.round(LIFETIME.inviteMs / (24 * 60 * 60 * 1000)),
  });
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);
  const subject = momentDate
    ? `${first} shared a moment with you`
    : `${first} wants to share a moment with you`;
  const mail: Rendered = {
    to,
    subject,
    html,
    text,
    fromName: name,
    images: photo
      ? [
          {
            filename: "moment.jpg",
            content: photo,
            contentType: "image/jpeg",
            cid: INVITE_PHOTO_CID,
          },
        ]
      : undefined,
  };
  return gmailIsConfigured() ? sendWithGmail(mail) : sendWithResend(mail);
}

export function sendVerifyEmail(to: string, token: string): Promise<void> {
  return send(to, "Confirm your email for Moments", {
    preview: "Confirm this address for your Moments account",
    heading: "Confirm your email",
    intro:
      "Open the link below and press Confirm to add this address to your Moments account. The link works for 24 hours.",
    buttonLabel: "Open the link",
    url: verifyLink(token),
    footnote: "If you did not ask for this, you can ignore this email.",
  });
}

export function sendResetEmail(to: string, token: string): Promise<void> {
  return send(to, "Reset your Moments password", {
    preview: "Choose a new password for Moments",
    heading: "Reset your password",
    intro:
      "Open the link below to choose a new password. The link works once and for 1 hour.",
    buttonLabel: "Choose a new password",
    url: resetLink(token),
    footnote:
      "If you did not ask for this, you can ignore this email. Your password has not changed.",
  });
}

/** Spec 0021 AC-6: tells the person their account was deleted and how to undo it. Nothing private goes in it. */
export function sendAccountDeletedEmail(
  to: string,
  info: { undoUntil: Date; keepDays: number },
): Promise<void> {
  const until = info.undoUntil.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return send(to, "Your Moments account was deleted", {
    preview: "Your Moments account was deleted. You can undo it until " + until,
    heading: "Your account was deleted",
    intro: `We hid your account and your Moments. If this was a mistake, sign in with your username and password until ${until} and press Restore my account. After that day only the owner of Moments can bring it back. Some data is kept for ${info.keepDays} days because the law asks us to.`,
    buttonLabel: "Sign in to restore",
    url: `${appUrl()}/sign-in`,
    footnote:
      "If you did not delete your account, change your password at once or reply to the person who runs your Moments.",
  });
}

/** Spec 0026 AC-12: tells an admin the daily purge failed. Counts and a link only, never an id or any content. */
export function sendPurgeAlertEmail(
  to: string,
  info: { mode: "dry" | "live"; status: "partial" | "failed"; failed: number; left: number },
): Promise<void> {
  const what =
    info.status === "failed"
      ? "The last purge run failed."
      : `The last purge run finished, but ${info.failed} ${info.failed === 1 ? "item" : "items"} could not be erased. They stay and the next run tries again.`;
  return send(to, "The Moments purge needs a look", {
    preview: "The daily purge did not finish cleanly",
    heading: "The daily purge needs a look",
    intro: `${what} Mode: ${info.mode === "live" ? "live" : "dry run"}. Waiting for the next run: ${info.left}. Open the Purge page for the details.`,
    buttonLabel: "Open the Purge page",
    url: `${appUrl()}/admin/purge`,
    footnote: "This mail is sent at most once a day and holds no names or content.",
  });
}

/** Spec 0022 AC-4: the admin sign in code. The code is the only secret in the mail and is never logged. */
export async function sendAdminCodeEmail(
  to: string,
  code: string,
): Promise<void> {
  const element = AdminCodeEmail({ code });
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);
  const mail: Rendered = { to, subject: "Your Moments admin code", html, text };
  return gmailIsConfigured() ? sendWithGmail(mail) : sendWithResend(mail);
}
