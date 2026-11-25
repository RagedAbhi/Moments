import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0020 AC-6, AC-13: the invite email's sender, subject and inline picture.

const sendMail = vi.fn<(options: Record<string, unknown>) => Promise<void>>();
const resendSend = vi.hoisted(() => vi.fn());
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: (o: Record<string, unknown>) => sendMail(o) }) } }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: resendSend };
  },
}));

beforeEach(() => {
  vi.resetModules();
  resendSend.mockReset();
  resendSend.mockResolvedValue({ error: null });
  sendMail.mockReset();
  sendMail.mockResolvedValue(undefined);
  process.env.GMAIL_USER = "moments.app@gmail.com";
  process.env.GMAIL_APP_PASSWORD = "app password";
  process.env.APP_URL = "https://moments.example";
});
afterEach(() => {
  delete process.env.GMAIL_USER;
  delete process.env.GMAIL_APP_PASSWORD;
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
});

describe("cleanName", () => {
  it("removes what could break a header or a quoted name", async () => {
    const { cleanName } = await import("./email");
    expect(cleanName('Abhi" <evil@x.com>\r\nBcc: a@b.com')).not.toMatch(/[<>"\r\n]/);
    expect(cleanName("  Abhi   Khadanga ")).toBe("Abhi Khadanga");
    expect(cleanName("x".repeat(200))).toHaveLength(60);
    expect(cleanName("\u0000\u0007")).toBe("");
  });
});

describe("sendInviteEmail", () => {
  it("sends from the app address under the inviter's name, with a link and the date in the subject line", async () => {
    const { sendInviteEmail } = await import("./email");
    await sendInviteEmail({ to: "pal@example.com", token: "tok123", inviterName: "Abhi Khadanga" });

    expect(sendMail).toHaveBeenCalledTimes(1);
    const sent = sendMail.mock.calls[0][0];
    expect(sent.from).toBe('"Abhi Khadanga via Moments" <moments.app@gmail.com>');
    expect(sent.to).toBe("pal@example.com");
    expect(sent.subject).toBe("Abhi wants to share a moment with you");
    expect(String(sent.html)).toContain("https://moments.example/sign-up?invite=tok123");
    expect(sent.attachments).toBeUndefined();
  });

  it("cannot be made to change a header or the sender through the inviter's name", async () => {
    const { sendInviteEmail } = await import("./email");
    await sendInviteEmail({ to: "pal@example.com", token: "t", inviterName: 'Eve"\r\nBcc: victim@example.com <x@y.z>' });
    const sent = sendMail.mock.calls[0][0];
    expect(String(sent.from)).not.toMatch(/[\r\n]/);
    expect(String(sent.subject)).not.toMatch(/[\r\n]/);
    expect(String(sent.from).match(/</g)).toHaveLength(1); // only the app's own address
    expect(String(sent.from)).toMatch(/<moments\.app@gmail\.com>$/);
  });

  it("attaches the blurred picture inline and says when the Moment was shared", async () => {
    const { sendInviteEmail } = await import("./email");
    const photo = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    await sendInviteEmail({ to: "pal@example.com", token: "t", inviterName: "Abhi Khadanga", momentDate: "June 12, 2019", photo });

    const sent = sendMail.mock.calls[0][0];
    expect(sent.subject).toBe("Abhi shared a moment with you");
    expect(sent.attachments).toEqual([expect.objectContaining({ cid: "invite-photo", contentType: "image/jpeg", content: photo })]);
    expect(String(sent.html)).toContain("cid:invite-photo");
    expect(String(sent.html)).toContain("June 12, 2019");
  });

  it("through Resend keeps the configured address, adds the inviter's name, and sends the picture with a content id", async () => {
    delete process.env.GMAIL_USER;
    delete process.env.GMAIL_APP_PASSWORD;
    process.env.RESEND_API_KEY = "re_key";
    process.env.EMAIL_FROM = "Moments Team <hello@mail.example.com>";
    const { sendInviteEmail } = await import("./email");
    const photo = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    await sendInviteEmail({ to: "pal@example.com", token: "t", inviterName: "Abhi Khadanga", momentDate: "2019", photo });

    expect(sendMail).not.toHaveBeenCalled();
    const sent = resendSend.mock.calls[0][0];
    expect(sent.from).toBe('"Abhi Khadanga via Moments" <hello@mail.example.com>');
    expect(sent.attachments).toEqual([expect.objectContaining({ contentId: "invite-photo", content: photo })]);
  });

  it("never writes the address, the link or the body to the log when sending fails", async () => {
    const { sendInviteEmail, EmailSendError } = await import("./email");
    sendMail.mockRejectedValueOnce(Object.assign(new Error("nope pal@example.com"), { code: "ECONNECTION" }));
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(sendInviteEmail({ to: "pal@example.com", token: "secret-token", inviterName: "A" })).rejects.toBeInstanceOf(EmailSendError);
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).not.toContain("pal@example.com");
    expect(logged).not.toContain("secret-token");
    spy.mockRestore();
  });
});
