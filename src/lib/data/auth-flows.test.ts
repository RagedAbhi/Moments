import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDataError } from "./errors";

let server: MongoMemoryServer;
let flows: typeof import("./auth-flows");
let account: typeof import("./account");
let users: typeof import("./users");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "EmailToken" | "LoginAttempt" | "SignupAttempt" | "Friendship", mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  flows = await import("./auth-flows");
  account = await import("./account");
  users = await import("./users");
  M = {
    User: (await import("@/models/user")).User,
    EmailToken: (await import("@/models/email-token")).EmailToken,
    LoginAttempt: (await import("@/models/login-attempt")).LoginAttempt,
    SignupAttempt: (await import("@/models/signup-attempt")).SignupAttempt,
    Friendship: (await import("@/models/friendship")).Friendship,
  };
  await (await import("@/lib/db")).connectDb();
  await Promise.all(Object.values(M).map((m) => m.syncIndexes()));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
});

const password = "correct horse battery";
const signUp = (username: string) => users.createUser({ username, displayName: username.toUpperCase(), password });
const code = (c: string) => (e: unknown) => isDataError(e, c as never);

describe("sign up limit (AC-2)", () => {
  it("refuses the sixth sign up from one IP address in an hour", async () => {
    for (let i = 0; i < 5; i++) await flows.reserveSignup("9.9.9.9");
    await expect(flows.reserveSignup("9.9.9.9")).rejects.toSatisfy(code("TOO_MANY_SIGNUPS"));
    // Another address is not affected.
    await expect(flows.reserveSignup("8.8.8.8")).resolves.toBeTruthy();
  });

  it("gives the slot back when a sign up fails", async () => {
    for (let i = 0; i < 5; i++) {
      const id = await flows.reserveSignup("7.7.7.7");
      await flows.releaseSignup(id);
    }
    await expect(flows.reserveSignup("7.7.7.7")).resolves.toBeTruthy();
  });

  it("does not let parallel sign ups slip past the limit", async () => {
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => flows.reserveSignup("6.6.6.6")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
  });

  it("the counting rows delete themselves after an hour (TTL index)", async () => {
    const indexes = await M.SignupAttempt.listIndexes();
    expect(indexes.some((i: { expireAfterSeconds?: number }) => i.expireAfterSeconds === 3600)).toBe(true);
  });
});

describe("reset links (0003 AC-9, AC-12) after friend reset was removed (0017 AC-12)", () => {
  /** An account with a confirmed email, and a reset link mailed to it. */
  async function linkFor(username: string) {
    const owner = await signUp(username);
    const added = await account.setEmail(owner.id, { address: `${username}@example.com`, currentPassword: password });
    await account.verifyEmail(added.token);
    const request = await account.requestReset({ identifier: username, ip: "2.2.2.2" });
    return { owner, token: request!.token };
  }

  it("opening a link never uses it up, and a reset signs out every device", async () => {
    const { owner, token } = await linkFor("owner");
    await account.checkResetLink(token);
    await account.checkResetLink(token);

    const { userId } = await account.resetPassword({ token, newPassword: "a brand new password" });
    expect(userId).toBe(owner.id);
    expect((await flows.findSessionUser(owner.id))?.sessionVersion).toBe(owner.sessionVersion + 1);

    // Single use, and the old password no longer works.
    await expect(account.resetPassword({ token, newPassword: "another new password" })).rejects.toSatisfy(code("TOKEN_INVALID"));
    await expect(users.verifyLogin({ identifier: "owner", password, ip: "1.1.1.1" })).rejects.toSatisfy(code("INVALID_CREDENTIALS"));
  });

  it("a bad new password does not use up the link, and two at once work once", async () => {
    const { token } = await linkFor("owner");

    await expect(account.resetPassword({ token, newPassword: "short" })).rejects.toSatisfy(code("INVALID_PASSWORD"));
    await account.checkResetLink(token);

    const results = await Promise.allSettled([
      account.resetPassword({ token, newPassword: "first new password" }),
      account.resetPassword({ token, newPassword: "second new password" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("tells an expired link from one that never existed", async () => {
    const { token } = await linkFor("owner");
    await M.EmailToken.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(account.checkResetLink(token)).rejects.toSatisfy(code("TOKEN_EXPIRED"));
    await expect(account.checkResetLink("x".repeat(43))).rejects.toSatisfy(code("TOKEN_INVALID"));
  });

  it("a friend reset link issued before this release is refused as invalid (0017 AC-12)", async () => {
    const owner = await signUp("owner");
    const raw = "f".repeat(43);
    const { hashToken } = await import("./tokens");
    // Written straight to the collection: the model no longer allows this purpose.
    await M.EmailToken.collection.insertOne({
      userId: new mongoose.Types.ObjectId(owner.id),
      purpose: "friend_reset",
      tokenHash: hashToken(raw),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await expect(account.checkResetLink(raw)).rejects.toSatisfy(code("TOKEN_INVALID"));
    await expect(account.resetPassword({ token: raw, newPassword: "a brand new password" })).rejects.toSatisfy(code("TOKEN_INVALID"));
  });
});

describe("session helpers (AC-6, AC-14)", () => {
  it("bumping the version leaves the old cookie version behind", async () => {
    const user = await signUp("sam");
    const { sessionVersion } = await flows.bumpSessionVersion(user.id);
    expect(sessionVersion).toBe(user.sessionVersion + 1);
    expect((await flows.findSessionUser(user.id))?.sessionVersion).toBe(sessionVersion);
  });

  it("finds nobody for a junk or unknown id", async () => {
    expect(await flows.findSessionUser("not an id")).toBeNull();
    expect(await flows.findSessionUser("0".repeat(24))).toBeNull();
  });
});

describe("settings email status (AC-8)", () => {
  it("shows a pending change until its link is confirmed, then the verified address", async () => {
    const user = await signUp("sam");
    expect(await flows.getEmailStatus(user.id)).toEqual({ email: null, verified: false, pendingAddress: null });

    const { token } = await account.setEmail(user.id, { address: "Sam@Example.com", currentPassword: password });
    expect(await flows.getEmailStatus(user.id)).toEqual({ email: null, verified: false, pendingAddress: "sam@example.com" });

    await account.verifyEmail(token);
    expect(await flows.getEmailStatus(user.id)).toEqual({ email: "sam@example.com", verified: true, pendingAddress: null });
  });
});
