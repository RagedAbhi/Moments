import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDataError } from "./errors";
import { maskEmail } from "./rules";

// Spec 0017: an email is required at sign up, the account is pending until it is confirmed, and friend reset is gone.

let server: MongoMemoryServer;
let account: typeof import("./account");
let users: typeof import("./users");
let flows: typeof import("./auth-flows");
let friends: typeof import("./friends");
let invites: typeof import("./invites");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "EmailToken" | "LoginAttempt" | "Friendship" | "Invite" | "Notification", mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  account = await import("./account");
  users = await import("./users");
  flows = await import("./auth-flows");
  friends = await import("./friends");
  invites = await import("./invites");
  M = {
    User: (await import("@/models/user")).User,
    EmailToken: (await import("@/models/email-token")).EmailToken,
    LoginAttempt: (await import("@/models/login-attempt")).LoginAttempt,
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
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
});

const password = "correct horse battery";
const code = (c: string) => (e: unknown) => isDataError(e, c as never);
const ip = "1.1.1.1";

/** A sign up the way the action makes it: with an email, so the account is pending. */
const signUp = (username: string, email: string, inviteToken?: string) =>
  users.createUser({ username, displayName: username.toUpperCase(), password, email, inviteToken });

/** Sign up and confirm the email, so the account is active. */
async function activeUser(username: string, email = `${username}@example.com`) {
  const created = await signUp(username, email);
  const { token } = await account.startVerification(created.id);
  await account.verifyEmail(token);
  return created;
}

describe("sign up makes a pending account (AC-1, AC-2)", () => {
  it("saves a normalized, unconfirmed email and a pendingUntil about 7 days out", async () => {
    const before = Date.now();
    const created = await signUp("sam", "  Sam@Example.COM ");
    expect(created.pending).toBe(true);
    expect(created.email).toBe("sam@example.com");

    const row = await M.User.findById(created.id).lean();
    expect(row.email).toBe("sam@example.com");
    expect(row.emailVerifiedAt).toBeUndefined();
    const days = (row.pendingUntil.getTime() - before) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThan(7.01);
  });

  it("refuses a bad email and creates nothing", async () => {
    await expect(signUp("sam", "not an email")).rejects.toSatisfy(code("INVALID_EMAIL"));
    expect(await M.User.countDocuments()).toBe(0);
  });

  it("has an index that deletes a pending account by itself, and an email index for confirmed addresses only (AC-9, AC-13)", async () => {
    const indexes = (await M.User.listIndexes()) as Array<{
      key: Record<string, number>;
      expireAfterSeconds?: number;
      unique?: boolean;
      partialFilterExpression?: unknown;
    }>;
    const ttl = indexes.find((i) => "pendingUntil" in i.key);
    expect(ttl?.expireAfterSeconds).toBe(0);
    const email = indexes.find((i) => "email" in i.key);
    expect(email?.unique).toBe(true);
    expect(JSON.stringify(email?.partialFilterExpression)).toContain("emailVerifiedAt");
  });
});

describe("a pending account cannot sign in (AC-4)", () => {
  it("gives the pending result with a hidden address for the right password, and records no failure", async () => {
    await signUp("sam", "sam@example.com");
    const result = await users.verifyLogin({ identifier: "sam", password, ip });
    expect(result).toEqual({ pending: true, id: expect.any(String), username: "sam", maskedEmail: "s***@example.com" });
    expect(await M.LoginAttempt.countDocuments()).toBe(0);
  });

  it("does not reveal the account for a wrong password or an unknown name", async () => {
    await signUp("sam", "sam@example.com");
    await expect(users.verifyLogin({ identifier: "sam", password: "wrong password!", ip })).rejects.toSatisfy(code("INVALID_CREDENTIALS"));
    await expect(users.verifyLogin({ identifier: "nobody", password, ip })).rejects.toSatisfy(code("INVALID_CREDENTIALS"));
  });

  it("never gives a session user, even for a valid id (defense in depth)", async () => {
    const created = await signUp("sam", "sam@example.com");
    expect(await flows.findSessionUser(created.id)).toBeNull();
  });

  it("masks short and long names (AC-4)", () => {
    expect(maskEmail("abhi@gmail.com")).toBe("a***@gmail.com");
    expect(maskEmail("a@x.com")).toBe("a***@x.com");
    expect(maskEmail("")).toBe("***");
  });
});

describe("confirming the email (AC-5)", () => {
  it("is a first confirmation: the account becomes active and the link works once", async () => {
    const created = await signUp("sam", "sam@example.com");
    const { token } = await account.startVerification(created.id);

    const result = await account.verifyEmail(token);
    expect(result).toEqual({ userId: created.id, firstConfirmation: true });

    const row = await M.User.findById(created.id).lean();
    expect(row.emailVerifiedAt).toBeInstanceOf(Date);
    expect(row.pendingUntil).toBeUndefined();
    expect(row.pendingInviterId).toBeUndefined();
    await expect(account.verifyEmail(token)).rejects.toSatisfy(code("TOKEN_INVALID"));

    const login = await users.verifyLogin({ identifier: "sam", password, ip });
    expect(login).toMatchObject({ id: created.id });
    expect((login as { pending?: boolean }).pending).toBeFalsy();
    expect((await flows.findSessionUser(created.id))?.id).toBe(created.id);
  });

  it("a later email change in settings is not a first confirmation, and keeps the old address until confirmed", async () => {
    const user = await activeUser("sam");
    const added = await account.setEmail(user.id, { address: "new@example.com", currentPassword: password });
    expect((await M.User.findById(user.id).lean()).email).toBe("sam@example.com");
    const result = await account.verifyEmail(added.token);
    expect(result.firstConfirmation).toBe(false);
    expect((await M.User.findById(user.id).lean()).email).toBe("new@example.com");
  });

  it("caps the link at pendingUntil and never past 24 hours (AC-9)", async () => {
    const created = await signUp("sam", "sam@example.com");
    await M.User.updateOne({ _id: created.id }, { $set: { pendingUntil: new Date(Date.now() + 60 * 60 * 1000) } });
    await account.startVerification(created.id);
    const row = await M.EmailToken.findOne({ userId: created.id }).lean();
    expect(row.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 60 * 60 * 1000 + 1000);
  });

  it("tells a used link from an expired one (AC-5)", async () => {
    const created = await signUp("sam", "sam@example.com");
    const { token } = await account.startVerification(created.id);
    await M.EmailToken.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(account.verifyEmail(token)).rejects.toSatisfy(code("TOKEN_EXPIRED"));
  });
});

describe("one confirmed email per account (AC-3, AC-13)", () => {
  it("refuses sign up with an address already confirmed elsewhere", async () => {
    await activeUser("first", "shared@example.com");
    await expect(signUp("second", "shared@example.com")).rejects.toSatisfy(code("EMAIL_TAKEN"));
  });

  it("allows sign up with an address that only sits unconfirmed on another pending account", async () => {
    await signUp("first", "shared@example.com");
    await expect(signUp("second", "shared@example.com")).resolves.toMatchObject({ pending: true });
  });

  it("the real owner can still add that address in settings while a pending copy exists", async () => {
    await signUp("squatter", "owner@example.com");
    const owner = await activeUser("owner", "first@example.com");
    const added = await account.setEmail(owner.id, { address: "owner@example.com", currentPassword: password });
    await expect(account.verifyEmail(added.token)).resolves.toMatchObject({ userId: owner.id });
  });

  it("the second pending account gets EMAIL_TAKEN when it confirms after the first (race)", async () => {
    const a = await signUp("first", "shared@example.com");
    const b = await signUp("second", "shared@example.com");
    const ta = await account.startVerification(a.id);
    const tb = await account.startVerification(b.id);
    await account.verifyEmail(ta.token);
    await expect(account.verifyEmail(tb.token)).rejects.toSatisfy(code("EMAIL_TAKEN"));
  });
});

describe("a new link, and a different address (AC-6, AC-7)", () => {
  it("resend sends to the saved address, replaces the earlier link, and stops after 3 in 15 minutes", async () => {
    const created = await signUp("sam", "sam@example.com");
    const first = await account.resendVerification({ username: "sam", ip });
    expect(first?.address).toBe("sam@example.com");
    const second = await account.resendVerification({ username: "SAM", ip });
    await expect(account.verifyEmail(first!.token)).rejects.toSatisfy(code("TOKEN_INVALID"));
    expect(await M.EmailToken.countDocuments({ userId: created.id, purpose: "verify" })).toBe(1);
    await expect(account.verifyEmail(second!.token)).resolves.toMatchObject({ firstConfirmation: true });
  });

  it("resend gives nothing for an unknown name or an active account, and is limited per IP address", async () => {
    await activeUser("active");
    expect(await account.resendVerification({ username: "nobody", ip })).toBeNull();
    expect(await account.resendVerification({ username: "active", ip })).toBeNull();
    for (let i = 0; i < 3; i++) await account.resendVerification({ username: "nobody", ip });
    await expect(account.resendVerification({ username: "nobody", ip })).rejects.toSatisfy(code("THROTTLED"));
  });

  it("changing the address replaces the saved address and the link", async () => {
    const created = await signUp("sam", "typo@example.com");
    const first = await account.startVerification(created.id);

    const changed = await account.changePendingEmail(created.id, { address: " Right@Example.com ", ip });
    expect(changed.address).toBe("right@example.com");
    expect((await M.User.findById(created.id).lean()).email).toBe("right@example.com");
    await expect(account.verifyEmail(first.token)).rejects.toSatisfy(code("TOKEN_INVALID"));
    await expect(account.verifyEmail(changed.token)).resolves.toMatchObject({ firstConfirmation: true });
  });

  it("changing the address is refused for a bad address, a confirmed one elsewhere, and an active account", async () => {
    await activeUser("taken", "taken@example.com");
    const pending = await signUp("sam", "sam@example.com");
    await expect(account.changePendingEmail(pending.id, { address: "nope", ip })).rejects.toSatisfy(code("INVALID_EMAIL"));
    await expect(account.changePendingEmail(pending.id, { address: "taken@example.com", ip })).rejects.toSatisfy(code("EMAIL_TAKEN"));
    const active = await activeUser("grown");
    await expect(account.changePendingEmail(active.id, { address: "x@example.com", ip })).rejects.toSatisfy(code("NOT_FOUND"));
  });

  it("changing the address cannot be looped to mail people: it shares the mail limit (AC-7)", async () => {
    const pending = await signUp("sam", "sam@example.com");
    for (let i = 0; i < 3; i++) await account.changePendingEmail(pending.id, { address: `a${i}@example.com`, ip });
    await expect(account.changePendingEmail(pending.id, { address: "a9@example.com", ip })).rejects.toSatisfy(code("THROTTLED"));
  });

  it("the shared sign in check works for a pending account with the right password only (AC-7)", async () => {
    await signUp("sam", "sam@example.com");
    await expect(users.checkCredentials({ identifier: "sam", password: "wrong password!", ip })).rejects.toSatisfy(code("INVALID_CREDENTIALS"));
    expect(await users.checkCredentials({ identifier: "sam", password, ip })).toMatchObject({ pending: true });
  });
});

describe("a pending account owns nothing (AC-9)", () => {
  it("is not found by username, search or friend request", async () => {
    const viewer = await activeUser("viewer");
    const pending = await signUp("ghost", "ghost@example.com");

    await expect(friends.findUserByUsername(viewer.id, "ghost")).rejects.toSatisfy(code("NOT_FOUND"));
    expect(await friends.searchPeople(viewer.id, "gho")).toEqual([]);
    await expect(friends.requestFriend(viewer.id, pending.id)).rejects.toSatisfy(code("NOT_FOUND"));
  });

  it("is found once it is confirmed", async () => {
    const viewer = await activeUser("viewer");
    await activeUser("ghost");
    expect((await friends.searchPeople(viewer.id, "gho")).map((p) => p.username)).toEqual(["ghost"]);
  });
});

describe("invite sign up (AC-10)", () => {
  it("uses up the invite at once, but makes the friendship only when the email is confirmed", async () => {
    const inviter = await activeUser("inviter");
    const invite = await invites.createInvite(inviter.id);

    const newcomer = await signUp("newbie", "newbie@example.com", invite.token);
    expect(await M.Friendship.countDocuments()).toBe(0);
    expect((await M.User.findById(newcomer.id).lean()).pendingInviterId.toString()).toBe(inviter.id);
    await expect(signUp("another", "another@example.com", invite.token)).rejects.toSatisfy(code("INVITE_USED"));

    const { token } = await account.startVerification(newcomer.id);
    await account.verifyEmail(token);

    const rows = await M.Friendship.find().lean();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("accepted");
    expect(await M.Notification.countDocuments({ recipientId: inviter.id, type: "friend_accepted" })).toBe(1);
    expect((await M.User.findById(newcomer.id).lean()).pendingInviterId).toBeUndefined();
  });

  it("turns an existing pending request between the pair into an accepted friendship", async () => {
    const inviter = await activeUser("inviter");
    const invite = await invites.createInvite(inviter.id);
    const newcomer = await signUp("newbie", "newbie@example.com", invite.token);
    // A request somehow already exists for the pair.
    const { friendshipPair } = await import("./rules");
    const { userIds, pairKey } = friendshipPair(inviter.id, newcomer.id);
    await M.Friendship.create({ userIds, pairKey, requesterId: newcomer.id, status: "pending" });

    const { token } = await account.startVerification(newcomer.id);
    await account.verifyEmail(token);
    expect((await M.Friendship.findOne({ pairKey }).lean()).status).toBe("accepted");
    expect(await M.Friendship.countDocuments()).toBe(1);
  });

  it("an account made with no email (old accounts, tests) is active and friends at once", async () => {
    const inviter = await activeUser("inviter");
    const invite = await invites.createInvite(inviter.id);
    const legacy = await users.createUser({ username: "legacy", displayName: "L", password, inviteToken: invite.token });
    expect(legacy.pending).toBe(false);
    expect(await M.Friendship.countDocuments({ status: "accepted" })).toBe(1);
  });
});

describe("password recovery is by confirmed email only (AC-11)", () => {
  it("sends nothing for a pending account's address or username", async () => {
    await signUp("sam", "sam@example.com");
    expect(await account.requestReset({ identifier: "sam@example.com", ip: "2.2.2.2" })).toBeNull();
    expect(await account.requestReset({ identifier: "sam", ip: "2.2.2.2" })).toBeNull();
  });

  it("finds the confirmed account even when an unconfirmed account holds the same address", async () => {
    await signUp("copy", "same@example.com"); // typed first, never confirmed
    const real = await activeUser("real", "same@example.com");
    const request = await account.requestReset({ identifier: "same@example.com", ip: "2.2.2.2" });
    expect(request?.userId).toBe(real.id);
  });
});

describe("old accounts with no email still work (AC-14)", () => {
  it("signs in as before and can add an email in settings", async () => {
    const legacy = await users.createUser({ username: "legacy", displayName: "L", password });
    expect(legacy.pending).toBe(false);
    expect(await users.verifyLogin({ identifier: "legacy", password, ip })).toMatchObject({ id: legacy.id });
    const added = await account.setEmail(legacy.id, { address: "legacy@example.com", currentPassword: password });
    await expect(account.verifyEmail(added.token)).resolves.toMatchObject({ firstConfirmation: false });
  });
});
