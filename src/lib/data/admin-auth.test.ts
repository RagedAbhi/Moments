import { createHash } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { isDataError } from "./errors";

// Spec 0022 AC-2 to AC-9: admin accounts, the password step, the code step, sessions, devices, events, commands.

const mails: { to: string; code: string }[] = [];
let failMail = false;
vi.mock("@/lib/email", () => ({
  sendAdminCodeEmail: async (to: string, code: string) => {
    if (failMail) throw new Error("mail down");
    mails.push({ to, code });
  },
}));

const PASSWORD = "a long admin password";
const CTX = { ip: "1.2.3.4", userAgent: "test-agent" };

let server: MongoMemoryServer;
let auth: typeof import("./admin-auth");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<string, mongoose.Model<any>>;
let adminId: Types.ObjectId;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  process.env.SESSION_SECRET = "x".repeat(40);
  await (await import("@/lib/db")).connectDb();
  auth = await import("./admin-auth");
  M = {
    Admin: (await import("@/models/admin")).Admin,
    AdminCode: (await import("@/models/admin-code")).AdminCode,
    AdminDevice: (await import("@/models/admin-device")).AdminDevice,
    AdminEvent: (await import("@/models/admin-event")).AdminEvent,
    AdminSession: (await import("@/models/admin-session")).AdminSession,
    LoginAttempt: (await import("@/models/login-attempt")).LoginAttempt,
    DailyAttempt: (await import("@/models/daily-attempt")).DailyAttempt,
  };
});

afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

beforeEach(async () => {
  for (const model of Object.values(M)) await model.deleteMany({});
  mails.length = 0;
  failMail = false;
  adminId = await auth.createAdmin({
    username: "Owner",
    email: "Owner@Example.com",
    password: PASSWORD,
  });
});

const events = async () =>
  (await M.AdminEvent.find({}).sort({ at: 1, _id: 1 }).lean()).map(
    (e) => e.kind as string,
  );
const start = (
  over: Partial<{
    username: string;
    password: string;
    deviceToken: string;
    ctx: typeof CTX;
  }> = {},
) =>
  auth.startAdminSignIn({
    username: "owner",
    password: PASSWORD,
    ctx: CTX,
    ...over,
  });

/** Password then code on a new device. */
async function signIn(remember = false) {
  const first = await start();
  if (first.step !== "code") throw new Error("expected a code step");
  const done = await auth.finishAdminSignIn({
    challenge: first.challenge,
    code: mails.at(-1)!.code,
    remember,
    ctx: CTX,
  });
  return { first, done };
}

describe("createAdmin (AC-2)", () => {
  it("makes one admin and refuses a second", async () => {
    expect(await M.Admin.countDocuments()).toBe(1);
    await expect(
      auth.createAdmin({
        username: "other",
        email: "o@example.com",
        password: PASSWORD,
      }),
    ).rejects.toThrow();
    expect(await M.Admin.countDocuments()).toBe(1);
  });

  it("refuses a short password, a bad name and a bad email", async () => {
    await M.Admin.deleteMany({});
    await expect(
      auth.createAdmin({
        username: "owner",
        email: "o@example.com",
        password: "short",
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_PASSWORD"));
    await expect(
      auth.createAdmin({
        username: "a!",
        email: "o@example.com",
        password: PASSWORD,
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_USERNAME"));
    await expect(
      auth.createAdmin({
        username: "owner",
        email: "nope",
        password: PASSWORD,
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_EMAIL"));
  });

  it("never stores the password in plain form", async () => {
    const row = await M.Admin.findOne({}).lean();
    expect(JSON.stringify(row)).not.toContain(PASSWORD);
    expect(await events()).toEqual(["admin_created"]);
  });
});

describe("password step (AC-3, AC-8)", () => {
  it("gives the same answer for a wrong name and a wrong password, and stores no typed name", async () => {
    const wrongName = await start({ username: "stranger-typed-name" }).catch(
      (e) => e,
    );
    const wrongPassword = await start({ password: "not the password!!" }).catch(
      (e) => e,
    );
    expect(isDataError(wrongName, "INVALID_CREDENTIALS")).toBe(true);
    expect(isDataError(wrongPassword, "INVALID_CREDENTIALS")).toBe(true);
    const dump = JSON.stringify([
      await M.LoginAttempt.find({}).lean(),
      await M.AdminEvent.find({}).lean(),
    ]);
    expect(dump).not.toContain("stranger-typed-name");
    const unknown = await M.AdminEvent.findOne({
      kind: "password_wrong",
      adminId: { $exists: false },
    });
    expect(unknown).not.toBeNull();
  });

  it("locks the sixth try inside the window, even with the right password, and writes `locked` once", async () => {
    for (let i = 0; i < 5; i++)
      await start({ password: "wrong password here" }).catch(() => undefined);
    for (let i = 0; i < 3; i++) {
      const refused = await start().catch((e) => e);
      expect(isDataError(refused, "THROTTLED")).toBe(true);
    }
    expect((await events()).filter((k) => k === "locked")).toHaveLength(1);
    expect(mails).toHaveLength(0);
  });

  it("lets at most 5 of 20 parallel wrong guesses reach the password check", async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        start({ password: "wrong password here" }).catch((e) => e),
      ),
    );
    // Rows are written before they are counted, so a burst may even refuse more than 15. Never more than 5 get through.
    expect(
      results.filter((e) => isDataError(e, "INVALID_CREDENTIALS")).length,
    ).toBeLessThanOrEqual(5);
    expect(
      results.every(
        (e) =>
          isDataError(e, "INVALID_CREDENTIALS") || isDataError(e, "THROTTLED"),
      ),
    ).toBe(true);
  });

  it("locks one username after 10 wrong tries from changing addresses, with a keyed key and no typed text", async () => {
    for (let i = 0; i < 10; i++) {
      await start({
        password: "wrong password here",
        ctx: { ip: `10.0.0.${i}`, userAgent: "t" },
      }).catch(() => undefined);
    }
    const refused = await start({
      ctx: { ip: "10.9.9.9", userAgent: "t" },
    }).catch((e) => e);
    expect(isDataError(refused, "THROTTLED")).toBe(true);
    const keys = (
      await M.LoginAttempt.find({ key: /^admin:user:/ }).lean()
    ).map((r) => r.key);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(key).not.toContain("owner");
      expect(key).not.toBe(
        `admin:user:${createHash("sha256").update("owner").digest("hex")}`,
      );
    }
  });

  it("unlock clears the lock and records admin_unlocked", async () => {
    for (let i = 0; i < 6; i++)
      await start({ password: "wrong password here" }).catch(() => undefined);
    await auth.unlockAdmin();
    expect((await start()).step).toBe("code");
    expect(await events()).toContain("admin_unlocked");
  });

  it("a stranger's wrong tries do not lock a valid device cookie", async () => {
    const { done } = await signIn(true);
    for (let i = 0; i < 8; i++)
      await start({ password: "wrong password here" }).catch(() => undefined);
    const again = await start({ deviceToken: done.deviceToken });
    expect(again.step).toBe("signed_in");
  });
});

describe("code step (AC-4)", () => {
  it("sends a code to the admin's address and signs in with it once", async () => {
    const { first, done } = await signIn();
    expect(first.step === "code" && first.maskedEmail).toBe("o***@example.com");
    expect(mails[0].to).toBe("owner@example.com");
    expect(mails[0].code).toMatch(/^\d{6}$/);
    expect(done.sessionToken).toBeTruthy();
    await expect(
      auth.finishAdminSignIn({
        challenge: (first as { challenge: string }).challenge,
        code: mails[0].code,
        remember: false,
        ctx: CTX,
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "TOKEN_EXPIRED"));
  });

  it("does not store the code in plain form", async () => {
    await start();
    const dump = JSON.stringify(await M.AdminCode.find({}).lean());
    expect(dump).not.toContain(mails[0].code + '"');
  });

  it("kills the code after 5 wrong tries", async () => {
    const first = await start();
    if (first.step !== "code") throw new Error("x");
    const wrong = mails[0].code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) {
      const e = await auth
        .finishAdminSignIn({
          challenge: first.challenge,
          code: wrong,
          remember: false,
          ctx: CTX,
        })
        .catch((x) => x);
      expect(isDataError(e, "INVALID_CREDENTIALS")).toBe(true);
    }
    const fifth = await auth
      .finishAdminSignIn({
        challenge: first.challenge,
        code: wrong,
        remember: false,
        ctx: CTX,
      })
      .catch((x) => x);
    expect(isDataError(fifth, "TOKEN_EXPIRED")).toBe(true);
    const right = await auth
      .finishAdminSignIn({
        challenge: first.challenge,
        code: mails[0].code,
        remember: false,
        ctx: CTX,
      })
      .catch((x) => x);
    expect(isDataError(right, "TOKEN_EXPIRED")).toBe(true);
  });

  it("refuses a code step past 20 wrong codes in a day, until unlock", async () => {
    await M.DailyAttempt.insertMany(
      Array.from({ length: 20 }, () => ({
        key: `admin:codewrong:${adminId}`,
        at: new Date(),
      })),
    );
    const first = await start();
    if (first.step !== "code") throw new Error("expected a code step");
    const refused = await auth
      .finishAdminSignIn({
        challenge: first.challenge,
        code: mails.at(-1)!.code,
        remember: false,
        ctx: CTX,
      })
      .catch((e) => e);
    expect(isDataError(refused, "THROTTLED")).toBe(true);
    await auth.unlockAdmin();
    const done = await auth.finishAdminSignIn({
      challenge: first.challenge,
      code: mails.at(-1)!.code,
      remember: false,
      ctx: CTX,
    });
    expect(done.sessionToken).toBeTruthy();
  });

  it("counts each wrong code against the daily cap", async () => {
    const first = await start();
    if (first.step !== "code") throw new Error("expected a code step");
    await auth
      .finishAdminSignIn({
        challenge: first.challenge,
        code: "000000",
        remember: false,
        ctx: CTX,
      })
      .catch(() => undefined);
    expect(
      await M.DailyAttempt.countDocuments({
        key: `admin:codewrong:${adminId}`,
      }),
    ).toBe(1);
  });

  it("makes one session from two parallel right codes", async () => {
    const first = await start();
    if (first.step !== "code") throw new Error("x");
    const tries = await Promise.all(
      [1, 2].map(() =>
        auth
          .finishAdminSignIn({
            challenge: first.challenge,
            code: mails[0].code,
            remember: false,
            ctx: CTX,
          })
          .catch((e) => e),
      ),
    );
    expect(tries.filter((t) => !(t instanceof Error))).toHaveLength(1);
    expect(await M.AdminSession.countDocuments()).toBe(1);
  });

  it("refuses a code after 10 minutes", async () => {
    const first = await start();
    if (first.step !== "code") throw new Error("x");
    await M.AdminCode.updateMany(
      {},
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    const e = await auth
      .finishAdminSignIn({
        challenge: first.challenge,
        code: mails[0].code,
        remember: false,
        ctx: CTX,
      })
      .catch((x) => x);
    expect(isDataError(e, "TOKEN_EXPIRED")).toBe(true);
    expect(await auth.findCodeStep(first.challenge)).toBeNull();
  });

  it("refuses the fourth code in a window with a `locked` event and no mail", async () => {
    for (let i = 0; i < 3; i++) await start();
    const e = await start().catch((x) => x);
    expect(isDataError(e, "THROTTLED")).toBe(true);
    expect(mails).toHaveLength(3);
    expect(
      await M.AdminEvent.countDocuments({ kind: "locked", detail: "code" }),
    ).toBe(1);
  });

  it("cleans up when the mail cannot be sent", async () => {
    failMail = true;
    const e = await start().catch((x) => x);
    expect(isDataError(e, "INVITE_MAIL_FAILED")).toBe(true);
    expect(await M.AdminCode.countDocuments()).toBe(0);
    expect(await M.AdminSession.countDocuments()).toBe(0);
    expect(await events()).toContain("code_failed");
    failMail = false;
    for (let i = 0; i < 3; i++) await start(); // the rate row was given back
  });
});

describe("sessions (AC-5, AC-7)", () => {
  it("is live until 30 minutes idle, then ends once with idle_end", async () => {
    const { done } = await signIn();
    expect(await auth.findAdminSession(done.sessionToken, CTX)).toMatchObject({
      username: "owner",
    });
    await M.AdminSession.updateMany(
      {},
      { $set: { expireAt: new Date(Date.now() - 1000) } },
    );
    expect(await auth.findAdminSession(done.sessionToken, CTX)).toBeNull();
    expect(await auth.findAdminSession(done.sessionToken, CTX)).toBeNull();
    expect((await events()).filter((k) => k === "idle_end")).toHaveLength(1);
  });

  it("moves the idle clock forward only when the last use is older than a minute", async () => {
    const { done } = await signIn();
    const before = (await M.AdminSession.findOne({}).lean())!;
    await auth.findAdminSession(done.sessionToken, CTX);
    expect((await M.AdminSession.findOne({}).lean())!.expireAt).toEqual(
      before.expireAt,
    );
    await M.AdminSession.updateMany(
      {},
      { $set: { lastSeenAt: new Date(Date.now() - 120_000) } },
    );
    await auth.findAdminSession(done.sessionToken, CTX);
    expect(
      (await M.AdminSession.findOne({}).lean())!.expireAt.getTime(),
    ).toBeGreaterThan(before.expireAt.getTime());
  });

  it("sign out ends the session and records sign_out", async () => {
    const { done } = await signIn();
    await auth.endAdminSession(done.sessionToken, CTX);
    expect(await auth.findAdminSession(done.sessionToken, CTX)).toBeNull();
    expect(await events()).toContain("sign_out");
  });

  it("keeps the previous sign in, not the current one", async () => {
    await signIn();
    expect((await auth.adminProfile(adminId))!.previousSignInAt).toBeNull();
    await signIn();
    expect((await auth.adminProfile(adminId))!.previousSignInAt).toBeInstanceOf(
      Date,
    );
  });

  it("returns the newest events first, including unknown names", async () => {
    await start({ username: "nobody" }).catch(() => undefined);
    const rows = await auth.recentAdminEvents(20);
    expect(rows[0].kind).toBe("password_wrong");
    expect(rows[0].known).toBe(false);
  });
});

describe("remembered devices (AC-6)", () => {
  it("saves nothing when the box is not ticked", async () => {
    await signIn(false);
    expect(await M.AdminDevice.countDocuments()).toBe(0);
  });

  it("skips the code on a remembered device, and writes the events from the table", async () => {
    const { done } = await signIn(true);
    expect(await M.AdminDevice.countDocuments()).toBe(1);
    mails.length = 0;
    const again = await start({ deviceToken: done.deviceToken });
    expect(again.step).toBe("signed_in");
    expect(mails).toHaveLength(0);
    const kinds = await events();
    for (const k of [
      "password_ok",
      "code_sent",
      "code_ok",
      "sign_in",
      "device_trusted",
      "device_used",
    ])
      expect(kinds).toContain(k);
  });

  it("still needs the password on a remembered device", async () => {
    const { done } = await signIn(true);
    const e = await start({
      deviceToken: done.deviceToken,
      password: "wrong password here",
    }).catch((x) => x);
    expect(isDataError(e, "INVALID_CREDENTIALS")).toBe(true);
  });

  it("does not work after it expires", async () => {
    const { done } = await signIn(true);
    await M.AdminDevice.updateMany(
      {},
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    expect((await start({ deviceToken: done.deviceToken })).step).toBe("code");
  });

  it("forgetting a device ends its sessions and records device_forgotten", async () => {
    const { done } = await signIn(true);
    const [device] = await auth.listAdminDevices(adminId);
    await auth.forgetAdminDevice(adminId, device.id, CTX);
    expect(await auth.findAdminSession(done.sessionToken, CTX)).toBeNull();
    expect((await start({ deviceToken: done.deviceToken })).step).toBe("code");
    expect(await events()).toContain("device_forgotten");
    await expect(
      auth.forgetAdminDevice(adminId, device.id, CTX),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));
  });
});

describe("changeAdminPassword (AC-9)", () => {
  it("ends sessions, forgets devices, clears locks and records password_changed", async () => {
    const { done } = await signIn(true);
    for (let i = 0; i < 6; i++)
      await start({ password: "wrong password here" }).catch(() => undefined);
    await auth.changeAdminPassword({
      password: "another long password",
      email: "new@example.com",
    });
    expect(await auth.findAdminSession(done.sessionToken, CTX)).toBeNull();
    expect(await M.AdminDevice.countDocuments()).toBe(0);
    expect(await M.LoginAttempt.countDocuments({ key: /^admin:/ })).toBe(0);
    expect(await events()).toContain("password_changed");
    expect(
      (
        await start({
          password: "another long password",
          deviceToken: done.deviceToken,
        })
      ).step,
    ).toBe("code");
    expect(mails.at(-1)!.to).toBe("new@example.com");
  });

  it("refuses a short password", async () => {
    await expect(
      auth.changeAdminPassword({ password: "short" }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_PASSWORD"));
  });
});
