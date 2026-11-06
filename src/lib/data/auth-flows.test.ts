import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDataError } from "./errors";
import { friendshipPair } from "./rules";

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

async function befriend(a: string, b: string) {
  const { userIds, pairKey } = friendshipPair(a, b);
  await M.Friendship.create({ userIds, pairKey, requesterId: a, status: "accepted", respondedAt: new Date() });
}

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

describe("friend reset (AC-10, AC-11)", () => {
  it("lets an accepted friend make a link for a person with no verified email, and the notice follows the reset", async () => {
    const owner = await signUp("owner");
    const friend = await signUp("friend");
    await befriend(owner.id, friend.id);

    expect(await flows.canHelpReset(friend.id, owner.id)).toBe(true);
    const { token } = await flows.createFriendReset(friend.id, owner.id);
    await account.checkResetLink(token); // opening never uses it up
    await account.checkResetLink(token);

    const { userId } = await account.resetPassword({ token, newPassword: "a brand new password" });
    expect(userId).toBe(owner.id);

    const notice = await flows.getResetNotice(owner.id);
    expect(notice?.byName).toBe("FRIEND");
    await flows.dismissResetNotice(owner.id);
    expect(await flows.getResetNotice(owner.id)).toBeNull();

    // Single use, and the old password no longer works.
    await expect(account.resetPassword({ token, newPassword: "another new password" })).rejects.toSatisfy(code("TOKEN_INVALID"));
    await expect(users.verifyLogin({ username: "owner", password, ip: "1.1.1.1" })).rejects.toSatisfy(code("INVALID_CREDENTIALS"));
  });

  it("signs out every device through the session version", async () => {
    const owner = await signUp("owner");
    const friend = await signUp("friend");
    await befriend(owner.id, friend.id);
    const { token } = await flows.createFriendReset(friend.id, owner.id);
    await account.resetPassword({ token, newPassword: "a brand new password" });
    const after = await flows.findSessionUser(owner.id);
    expect(after?.sessionVersion).toBe(owner.sessionVersion + 1);
  });

  it("gives the same refusal to a non friend and to a person with a verified email", async () => {
    const owner = await signUp("owner");
    const stranger = await signUp("stranger");
    const friend = await signUp("friend");
    await befriend(owner.id, friend.id);

    await expect(flows.createFriendReset(stranger.id, owner.id)).rejects.toSatisfy(code("CANNOT_HELP"));
    expect(await flows.canHelpReset(stranger.id, owner.id)).toBe(false);

    const { token } = await account.setEmail(owner.id, { address: "owner@example.com", currentPassword: password });
    await account.verifyEmail(token);
    await expect(flows.createFriendReset(friend.id, owner.id)).rejects.toSatisfy(code("CANNOT_HELP"));
    expect(await flows.canHelpReset(friend.id, owner.id)).toBe(false);
    await expect(flows.createFriendReset(owner.id, owner.id)).rejects.toSatisfy(code("CANNOT_HELP"));
  });

  it("replaces an earlier link and caps links at 5 per 15 minutes", async () => {
    const owner = await signUp("owner");
    const friend = await signUp("friend");
    await befriend(owner.id, friend.id);

    const first = await flows.createFriendReset(friend.id, owner.id);
    const second = await flows.createFriendReset(friend.id, owner.id);
    await expect(account.checkResetLink(first.token)).rejects.toSatisfy(code("TOKEN_INVALID"));
    await account.checkResetLink(second.token);
    expect(await M.EmailToken.countDocuments({ userId: owner.id, purpose: "friend_reset" })).toBe(1);

    for (let i = 0; i < 3; i++) await flows.createFriendReset(friend.id, owner.id);
    await expect(flows.createFriendReset(friend.id, owner.id)).rejects.toSatisfy(code("THROTTLED"));
  });

  it("an email reset leaves no notice and clears an old one", async () => {
    const owner = await signUp("owner");
    const friend = await signUp("friend");
    await befriend(owner.id, friend.id);
    const friendLink = await flows.createFriendReset(friend.id, owner.id);
    await account.resetPassword({ token: friendLink.token, newPassword: "a brand new password" });
    expect(await flows.getResetNotice(owner.id)).not.toBeNull();

    const added = await account.setEmail(owner.id, { address: "owner@example.com", currentPassword: "a brand new password" });
    await account.verifyEmail(added.token);
    const request = await account.requestReset({ identifier: "owner", ip: "2.2.2.2" });
    await account.resetPassword({ token: request!.token, newPassword: "yet another password" });
    expect(await flows.getResetNotice(owner.id)).toBeNull();
  });

  it("a bad new password does not use up the link, and two at once work once", async () => {
    const owner = await signUp("owner");
    const friend = await signUp("friend");
    await befriend(owner.id, friend.id);
    const { token } = await flows.createFriendReset(friend.id, owner.id);

    await expect(account.resetPassword({ token, newPassword: "short" })).rejects.toSatisfy(code("INVALID_PASSWORD"));
    await account.checkResetLink(token);

    const results = await Promise.allSettled([
      account.resetPassword({ token, newPassword: "first new password" }),
      account.resetPassword({ token, newPassword: "second new password" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("tells an expired link from one that never existed", async () => {
    const owner = await signUp("owner");
    const friend = await signUp("friend");
    await befriend(owner.id, friend.id);
    const { token } = await flows.createFriendReset(friend.id, owner.id);
    await M.EmailToken.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(account.checkResetLink(token)).rejects.toSatisfy(code("TOKEN_EXPIRED"));
    await expect(account.checkResetLink("x".repeat(43))).rejects.toSatisfy(code("TOKEN_INVALID"));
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
