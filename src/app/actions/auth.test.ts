import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MESSAGES } from "@/lib/messages";

// Auth Server Actions for spec 0017 (email required at sign up) on an in memory MongoDB, with the session,
// the headers and the mail sender swapped out. The data rules are tested in src/lib/data/email-required.test.ts.

const mail = vi.hoisted(() => ({ sent: [] as Array<{ to: string; token: string }>, fail: null as null | "NO_DOMAIN" | "FAILED" }));
const sessions = vi.hoisted(() => ({ created: [] as string[] }));

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "5.5.5.5" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock("@/lib/session", () => ({
  createSession: async (id: string) => {
    sessions.created.push(id);
  },
  destroySession: async () => undefined,
  verifySession: async () => ({ id: "none" }),
}));
vi.mock("@/lib/email", () => {
  class EmailSendError extends Error {
    reason: string;
    constructor(reason: string) {
      super(reason);
      this.reason = reason;
    }
  }
  return {
    EmailSendError,
    sendVerifyEmail: async (to: string, token: string) => {
      if (mail.fail) throw new EmailSendError(mail.fail);
      mail.sent.push({ to, token });
    },
    sendResetEmail: async () => undefined,
  };
});

let server: MongoMemoryServer;
let actions: typeof import("./auth");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "EmailToken" | "LoginAttempt" | "SignupAttempt" | "Friendship" | "Invite" | "Notification", mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  actions = await import("./auth");
  M = {
    User: (await import("@/models/user")).User,
    EmailToken: (await import("@/models/email-token")).EmailToken,
    LoginAttempt: (await import("@/models/login-attempt")).LoginAttempt,
    SignupAttempt: (await import("@/models/signup-attempt")).SignupAttempt,
    Friendship: (await import("@/models/friendship")).Friendship,
    Invite: (await import("@/models/invite")).Invite,
    Notification: (await import("@/models/notification")).Notification,
  };
  await (await import("@/lib/db")).connectDb();
  await Promise.all(Object.values(M).map((m) => m.syncIndexes()));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  mail.sent.length = 0;
  mail.fail = null;
  sessions.created.length = 0;
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
});

const password = "correct horse battery";
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const signUpForm = (over: Record<string, string> = {}) =>
  form({ fullName: "Sam", displayName: "Sam", email: "sam@example.com", password, ...over });
const redirectOf = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (error) {
    const message = (error as Error).message;
    if (message.startsWith("REDIRECT:")) return message.slice("REDIRECT:".length);
    throw error;
  }
  return null;
};

describe("signUp (AC-1, AC-2, AC-8)", () => {
  it("asks for a valid email and creates nothing without one", async () => {
    const missing = await actions.signUp({}, signUpForm({ email: "" }));
    expect(missing.errors?.email).toBe(MESSAGES.emailInvalid);
    const bad = await actions.signUp({}, signUpForm({ email: "nope" }));
    expect(bad.errors?.email).toBe(MESSAGES.emailInvalid);
    expect(await M.User.countDocuments()).toBe(0);
    expect(mail.sent).toHaveLength(0);
  });

  it("creates a pending account, mails the link, and signs nobody in", async () => {
    const state = await actions.signUp({}, signUpForm({ email: "  Sam@Example.com " }));
    expect(state).toMatchObject({ ok: true, sentTo: "sam@example.com", message: MESSAGES.checkYourEmail });
    expect(sessions.created).toEqual([]);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe("sam@example.com");

    const row = await M.User.findOne({ username: "sam" }).lean();
    expect(row.pendingUntil).toBeInstanceOf(Date);
    expect(row.emailVerifiedAt).toBeUndefined();
  });

  it("refuses an address already confirmed on another account, and makes a new username when one is taken", async () => {
    await M.User.create({ username: "other", displayName: "O", passwordHash: "x", email: "sam@example.com", emailVerifiedAt: new Date() });
    const taken = await actions.signUp({}, signUpForm());
    expect(taken.errors?.email).toBe(MESSAGES.emailTaken);

    await M.User.create({ username: "sam", displayName: "S", passwordHash: "x" });
    const name = await actions.signUp({}, signUpForm({ email: "fresh@example.com" }));
    expect(name.ok).toBe(true);
    expect(await M.User.countDocuments({ username: "sam2" })).toBe(1);
  });

  it("keeps the pending account and shows the pending panel when the mail fails, with no usable link left", async () => {
    mail.fail = "FAILED";
    const state = await actions.signUp({}, signUpForm());
    expect(state.pending).toEqual({ username: "sam", maskedEmail: "s***@example.com" });
    expect(state.message).toBe(MESSAGES.emailSendFailed);
    expect(await M.User.countDocuments({ username: "sam" })).toBe(1);
    expect(await M.EmailToken.countDocuments()).toBe(0);

    // A retry from the sign in screen works, and a second sign up does not say "username taken" from the panel.
    mail.fail = null;
    const resend = await actions.resendVerificationAction({}, form({ username: "sam" }));
    expect(resend.ok).toBe(true);
    expect(mail.sent).toHaveLength(1);
  });

  it("says there is no sending domain when the test sender refuses", async () => {
    mail.fail = "NO_DOMAIN";
    const state = await actions.signUp({}, signUpForm());
    expect(state.message).toBe(MESSAGES.noSendingDomain);
    expect(state.pending?.username).toBe("sam");
  });
});

describe("signIn for a pending account (AC-4)", () => {
  it("makes no session and shows the pending state for the right password only", async () => {
    await actions.signUp({}, signUpForm());

    const right = await actions.signIn({}, form({ username: "sam", password }));
    expect(right.pending).toEqual({ username: "sam", maskedEmail: "s***@example.com" });
    expect(sessions.created).toEqual([]);
    expect(await M.LoginAttempt.countDocuments({ key: { $regex: "^(ip|user):" } })).toBe(0);

    const wrong = await actions.signIn({}, form({ username: "sam", password: "wrong password!" }));
    expect(wrong.pending).toBeUndefined();
    expect(wrong.message).toBe(MESSAGES.wrongCredentials);
    const unknown = await actions.signIn({}, form({ username: "nobody", password }));
    expect(unknown.message).toBe(MESSAGES.wrongCredentials);
  });

  it("signs in as before once the email is confirmed", async () => {
    await actions.signUp({}, signUpForm());
    await M.User.updateOne({ username: "sam" }, { $set: { emailVerifiedAt: new Date() }, $unset: { pendingUntil: 1 } });
    const to = await redirectOf(() => actions.signIn({}, form({ username: "sam", password })));
    expect(to).toBe("/");
    expect(sessions.created).toHaveLength(1);
  });
});

describe("verifyEmailAction (AC-5)", () => {
  it("sends a first confirmation to sign in with the message flag, and signs nobody in", async () => {
    await actions.signUp({}, signUpForm());
    const token = mail.sent[0].token;
    const to = await redirectOf(() => actions.verifyEmailAction({}, form({ token })));
    expect(to).toBe("/sign-in?verified=1");
    expect(sessions.created).toEqual([]);
    const row = await M.User.findOne({ username: "sam" }).lean();
    expect(row.emailVerifiedAt).toBeInstanceOf(Date);
    expect(row.pendingUntil).toBeUndefined();
  });

  it("shows the reason for a used link", async () => {
    await actions.signUp({}, signUpForm());
    const token = mail.sent[0].token;
    await redirectOf(() => actions.verifyEmailAction({}, form({ token })));
    const again = await actions.verifyEmailAction({}, form({ token }));
    expect(again.linkReason).toBe("invalid");
  });

  it("a settings change stays on the page with ok", async () => {
    await actions.signUp({}, signUpForm());
    await redirectOf(() => actions.verifyEmailAction({}, form({ token: mail.sent[0].token })));
    const user = await M.User.findOne({ username: "sam" }).lean();
    const { setEmail } = await import("@/lib/data/account");
    const added = await setEmail(user._id.toString(), { address: "new@example.com", currentPassword: password });
    const state = await actions.verifyEmailAction({}, form({ token: added.token }));
    expect(state.ok).toBe(true);
  });

  it("tells the person to sign in and pick another address when it was confirmed elsewhere first", async () => {
    await actions.signUp({}, signUpForm());
    await actions.signUp({}, signUpForm({ fullName: "Twin", displayName: "Twin" }));
    const [first, second] = mail.sent;
    await redirectOf(() => actions.verifyEmailAction({}, form({ token: first.token })));
    const state = await actions.verifyEmailAction({}, form({ token: second.token }));
    expect(state.message).toBe(MESSAGES.emailTakenAtConfirm);
  });
});

describe("resendVerificationAction (AC-6)", () => {
  it("gives the same reply for an unknown name, an active account and a pending one", async () => {
    await actions.signUp({}, signUpForm());
    mail.sent.length = 0;
    const pending = await actions.resendVerificationAction({}, form({ username: "sam" }));
    const unknown = await actions.resendVerificationAction({}, form({ username: "nobody" }));
    expect(pending).toEqual(unknown);
    expect(pending.message).toBe(MESSAGES.verifyResendReply);
    expect(mail.sent).toHaveLength(1);
  });
});

describe("changePendingEmailAction (AC-7)", () => {
  it("needs the right password, and then mails the new address", async () => {
    await actions.signUp({}, signUpForm({ email: "typo@example.com" }));
    mail.sent.length = 0;

    const wrong = await actions.changePendingEmailAction({}, form({ username: "sam", password: "wrong password!", address: "right@example.com" }));
    expect(wrong.message).toBe(MESSAGES.wrongCredentials);
    expect(mail.sent).toHaveLength(0);

    const right = await actions.changePendingEmailAction({}, form({ username: "sam", password, address: "right@example.com" }));
    expect(right).toMatchObject({ ok: true, sentTo: "right@example.com" });
    expect(mail.sent.map((m) => m.to)).toEqual(["right@example.com"]);
    expect((await M.User.findOne({ username: "sam" }).lean()).email).toBe("right@example.com");
  });

  it("refuses a bad address, one confirmed elsewhere, and an account that is already confirmed", async () => {
    await M.User.create({ username: "other", displayName: "O", passwordHash: "x", email: "taken@example.com", emailVerifiedAt: new Date() });
    await actions.signUp({}, signUpForm());

    const bad = await actions.changePendingEmailAction({}, form({ username: "sam", password, address: "nope" }));
    expect(bad.errors?.address).toBe(MESSAGES.emailInvalid);
    const taken = await actions.changePendingEmailAction({}, form({ username: "sam", password, address: "taken@example.com" }));
    expect(taken.errors?.address).toBe(MESSAGES.emailTaken);

    await M.User.updateOne({ username: "sam" }, { $set: { emailVerifiedAt: new Date() }, $unset: { pendingUntil: 1 } });
    const done = await actions.changePendingEmailAction({}, form({ username: "sam", password, address: "x@example.com" }));
    expect(done.message).toBe(MESSAGES.alreadyConfirmed);
  });

  it("removes the link when the mail cannot be sent", async () => {
    await actions.signUp({}, signUpForm());
    mail.fail = "FAILED";
    const state = await actions.changePendingEmailAction({}, form({ username: "sam", password, address: "right@example.com" }));
    expect(state.message).toBe(MESSAGES.emailSendFailed);
    expect(await M.EmailToken.countDocuments()).toBe(0);
  });
});

describe("friend reset is gone (AC-12)", () => {
  it("exports no friend reset or notice actions", () => {
    expect(Object.keys(actions)).not.toContain("createFriendResetAction");
    expect(Object.keys(actions)).not.toContain("dismissResetNoticeAction");
  });

  it("the forgot password reply no longer mentions a friend", () => {
    expect(MESSAGES.forgotReply.toLowerCase()).not.toContain("friend");
    expect(MESSAGES.noSendingDomain.toLowerCase()).not.toContain("friend");
  });
});
