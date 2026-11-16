import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Which service sends the mail: Gmail when both GMAIL_ variables are set, otherwise Resend (spec 0003, 0017).

const gmail = vi.hoisted(() => ({ sendMail: vi.fn(), createTransport: vi.fn() }));
const resend = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock("nodemailer", () => ({
  default: { createTransport: (...args: unknown[]) => (gmail.createTransport(...args), { sendMail: gmail.sendMail }) },
}));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: resend.send };
  },
}));

const ENV = ["GMAIL_USER", "GMAIL_APP_PASSWORD", "RESEND_API_KEY", "EMAIL_FROM", "APP_URL"] as const;
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
  for (const k of ENV) delete process.env[k];
  process.env.APP_URL = "https://moments.test";
  vi.resetModules();
  vi.clearAllMocks();
  gmail.sendMail.mockResolvedValue({});
  resend.send.mockResolvedValue({ error: null });
});

afterEach(() => {
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.restoreAllMocks();
});

const load = () => import("./email");

describe("sending with Gmail", () => {
  beforeEach(() => {
    process.env.GMAIL_USER = "spare@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "app password here";
    process.env.RESEND_API_KEY = "re_unused";
    process.env.EMAIL_FROM = "Moments <onboarding@resend.dev>";
  });

  it("is used when both Gmail variables are set, even if Resend is also set", async () => {
    const { sendVerifyEmail } = await load();
    await sendVerifyEmail("sam@example.com", "tok".repeat(15));
    expect(resend.send).not.toHaveBeenCalled();
    expect(gmail.sendMail).toHaveBeenCalledTimes(1);

    const mail = gmail.sendMail.mock.calls[0][0];
    expect(mail.to).toBe("sam@example.com");
    expect(mail.from).toBe("Moments <spare@gmail.com>");
    expect(mail.subject).toBe("Confirm your email for Moments");
    expect(mail.html).toContain("https://moments.test/verify-email/");
    expect(mail.text).toContain("https://moments.test/verify-email/");
  });

  it("logs in with the account and its app password", async () => {
    const { sendResetEmail } = await load();
    await sendResetEmail("sam@example.com", "tok".repeat(15));
    expect(gmail.createTransport).toHaveBeenCalledWith({
      service: "gmail",
      auth: { user: "spare@gmail.com", pass: "app password here" },
    });
  });

  it("turns a Gmail failure into the usual send error and logs no address, body or password", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    gmail.sendMail.mockRejectedValue(Object.assign(new Error("Invalid login for sam@example.com"), { code: "EAUTH" }));
    const { sendVerifyEmail, EmailSendError } = await load();

    await expect(sendVerifyEmail("sam@example.com", "tok".repeat(15))).rejects.toBeInstanceOf(EmailSendError);
    await expect(sendVerifyEmail("sam@example.com", "tok".repeat(15))).rejects.toMatchObject({ reason: "FAILED" });
    const logged = log.mock.calls.flat().join(" ");
    expect(logged).toContain("gmail login refused");
    expect(logged).not.toContain("sam@example.com");
    expect(logged).not.toContain("app password here");
  });

  it("is not used when only one Gmail variable is set", async () => {
    delete process.env.GMAIL_APP_PASSWORD;
    process.env.RESEND_API_KEY = "re_key";
    const { sendVerifyEmail } = await load();
    await sendVerifyEmail("sam@example.com", "tok".repeat(15));
    expect(gmail.sendMail).not.toHaveBeenCalled();
    expect(resend.send).toHaveBeenCalledTimes(1);
  });
});

describe("sending with Resend (later)", () => {
  it("is used when the Gmail variables are empty", async () => {
    process.env.RESEND_API_KEY = "re_key";
    process.env.EMAIL_FROM = "Moments <hello@mail.example.com>";
    const { sendResetEmail } = await load();
    await sendResetEmail("sam@example.com", "tok".repeat(15));
    expect(gmail.sendMail).not.toHaveBeenCalled();
    expect(resend.send).toHaveBeenCalledWith(
      expect.objectContaining({ from: "Moments <hello@mail.example.com>", to: "sam@example.com" }),
    );
  });

  it("still reports the no sending domain case", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    process.env.RESEND_API_KEY = "re_key";
    process.env.EMAIL_FROM = "Moments <onboarding@resend.dev>";
    resend.send.mockResolvedValue({ error: { name: "validation_error", message: "You can only send testing emails to your own email address" } });
    const { sendVerifyEmail } = await load();
    await expect(sendVerifyEmail("sam@example.com", "tok".repeat(15))).rejects.toMatchObject({ reason: "NO_DOMAIN" });
  });

  it("fails clearly when neither service is set up", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { sendVerifyEmail } = await load();
    await expect(sendVerifyEmail("sam@example.com", "tok".repeat(15))).rejects.toMatchObject({ reason: "FAILED" });
    expect(gmail.sendMail).not.toHaveBeenCalled();
    expect(resend.send).not.toHaveBeenCalled();
  });
});
