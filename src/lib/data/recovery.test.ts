import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDataError } from "./errors";
import { hashToken } from "./tokens";

let server: MongoMemoryServer;
let account: typeof import("./account");
let users: typeof import("./users");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "EmailToken" | "LoginAttempt", mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  account = await import("./account");
  users = await import("./users");
  M = {
    User: (await import("@/models/user")).User,
    EmailToken: (await import("@/models/email-token")).EmailToken,
    LoginAttempt: (await import("@/models/login-attempt")).LoginAttempt,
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
const newPassword = "a brand new password";
const signUp = (username: string) => users.createUser({ username, displayName: username.toUpperCase(), password });
const login = (username: string, pw: string, ip = "1.1.1.1") => users.verifyLogin({ identifier: username, password: pw, ip });
const code = (c: string) => (e: unknown) => isDataError(e, c as never);

/** A person with a verified email, made the way the real flow does it. */
async function withEmail(username: string, address = `${username}@example.com`) {
  const user = await signUp(username);
  const { token } = await account.setEmail(user.id, { address, currentPassword: password });
  await account.verifyEmail(token);
  return user;
}

describe("changePassword (AC-14)", () => {
  it("stores a new hash, bumps the version, and the new password signs in", async () => {
    const user = await signUp("abhi");
    const result = await account.changePassword(user.id, { current: password, next: newPassword });
    expect(result.sessionVersion).toBe(user.sessionVersion + 1);

    const row = await M.User.findById(user.id).lean();
    expect(row.sessionVersion).toBe(1);
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(row)).not.toContain(newPassword);
    await expect(login("abhi", password)).rejects.toSatisfy(code("INVALID_CREDENTIALS"));
    await expect(login("abhi", newPassword)).resolves.toMatchObject({ id: user.id, sessionVersion: 1 });
  });

  it("changes nothing when the current password is wrong or the new one is bad", async () => {
    const user = await signUp("abhi");
    const before = (await M.User.findById(user.id).lean()).passwordHash;
    await expect(account.changePassword(user.id, { current: "wrong wrong", next: newPassword })).rejects.toSatisfy(code("WRONG_PASSWORD"));
    await expect(account.changePassword(user.id, { current: password, next: "short" })).rejects.toSatisfy(code("INVALID_PASSWORD"));
    await expect(account.changePassword(user.id, { current: password, next: "x".repeat(129) })).rejects.toSatisfy(code("INVALID_PASSWORD"));
    const row = await M.User.findById(user.id).lean();
    expect(row.passwordHash).toBe(before);
    expect(row.sessionVersion).toBe(0);
  });

  it("stops accepting guesses after five wrong ones", async () => {
    const user = await signUp("abhi");
    for (let i = 0; i < 5; i++) {
      await expect(account.changePassword(user.id, { current: `wrong ${i} wrong`, next: newPassword })).rejects.toSatisfy(code("WRONG_PASSWORD"));
    }
    await expect(account.changePassword(user.id, { current: password, next: newPassword })).rejects.toSatisfy(code("THROTTLED"));
  });
});

describe("adding an email (AC-15)", () => {
  it("saves nothing on the account until the link is confirmed, then saves address and verified time together", async () => {
    const user = await signUp("abhi");
    const { token, address } = await account.setEmail(user.id, { address: "  Abhi@Example.COM ", currentPassword: password });
    expect(address).toBe("abhi@example.com");

    let row = await M.User.findById(user.id).lean();
    expect(row.email).toBeUndefined();
    expect(row.emailVerifiedAt).toBeUndefined();
    const pending = await M.EmailToken.findOne({ userId: user.id }).lean();
    expect(pending).toMatchObject({ purpose: "verify", email: "abhi@example.com" });
    expect(pending.tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(pending)).not.toContain(token);
    const hours = (pending.expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThan(24.1);

    await account.verifyEmail(token);
    row = await M.User.findById(user.id).lean();
    expect(row.email).toBe("abhi@example.com");
    expect(row.emailVerifiedAt).toBeInstanceOf(Date);
    expect(await M.EmailToken.countDocuments()).toBe(0);
  });

  it("needs the current password and a real address", async () => {
    const user = await signUp("abhi");
    await expect(account.setEmail(user.id, { address: "a@example.com", currentPassword: "wrong wrong" })).rejects.toSatisfy(code("WRONG_PASSWORD"));
    for (const bad of ["", "nope", "a@b", "a b@example.com", `${"x".repeat(250)}@example.com`]) {
      await expect(account.setEmail(user.id, { address: bad, currentPassword: password })).rejects.toSatisfy(code("INVALID_EMAIL"));
    }
    expect(await M.EmailToken.countDocuments()).toBe(0);
  });

  it("refuses an address another account uses, and says nothing about whose", async () => {
    await withEmail("first", "shared@example.com");
    const second = await signUp("second");
    const error = await account.setEmail(second.id, { address: "SHARED@example.com", currentPassword: password }).catch((e) => e);
    expect(isDataError(error, "EMAIL_TAKEN")).toBe(true);
    expect(error.message).not.toMatch(/first/i);
    expect(await M.EmailToken.countDocuments()).toBe(0);
  });

  it("lets the unique index win when two people verify the same address", async () => {
    const one = await signUp("one");
    const two = await signUp("two");
    const a = await account.setEmail(one.id, { address: "same@example.com", currentPassword: password });
    const b = await account.setEmail(two.id, { address: "same@example.com", currentPassword: password });
    await account.verifyEmail(a.token);
    await expect(account.verifyEmail(b.token)).rejects.toSatisfy(code("EMAIL_TAKEN"));
    expect((await M.User.findById(two.id).lean()).email).toBeUndefined();
  });

  it("replaces an earlier pending link, so only the newest works", async () => {
    const user = await signUp("abhi");
    const first = await account.setEmail(user.id, { address: "one@example.com", currentPassword: password });
    const second = await account.setEmail(user.id, { address: "two@example.com", currentPassword: password });
    expect(await M.EmailToken.countDocuments()).toBe(1);
    await expect(account.verifyEmail(first.token)).rejects.toSatisfy(code("TOKEN_INVALID"));
    await account.verifyEmail(second.token);
    expect((await M.User.findById(user.id).lean()).email).toBe("two@example.com");
  });

  it("allows 3 mails per 15 minutes and refuses the fourth", async () => {
    const user = await signUp("abhi");
    for (let i = 0; i < 3; i++) {
      await account.setEmail(user.id, { address: `a${i}@example.com`, currentPassword: password });
    }
    await expect(account.setEmail(user.id, { address: "a3@example.com", currentPassword: password })).rejects.toSatisfy(code("THROTTLED"));
    // The refused request left no extra row behind, so the wait does not grow.
    expect(await M.LoginAttempt.countDocuments({ key: `mail:user:${user.id}` })).toBe(3);
    await M.LoginAttempt.updateMany({}, { $set: { at: new Date(Date.now() - 16 * 60 * 1000) } });
    await expect(account.setEmail(user.id, { address: "a3@example.com", currentPassword: password })).resolves.toBeTruthy();
  });

  it("works once even when the link is opened twice at the same moment", async () => {
    const user = await signUp("abhi");
    const { token } = await account.setEmail(user.id, { address: "abhi@example.com", currentPassword: password });
    const results = await Promise.allSettled([account.verifyEmail(token), account.verifyEmail(token)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("says expired for an old link, and invalid for a used or unknown one", async () => {
    const user = await signUp("abhi");
    const { token } = await account.setEmail(user.id, { address: "abhi@example.com", currentPassword: password });
    await M.EmailToken.updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(account.verifyEmail(token)).rejects.toSatisfy(code("TOKEN_EXPIRED"));
    expect((await M.User.findById(user.id).lean()).email).toBeUndefined();

    const fresh = await account.setEmail(user.id, { address: "abhi@example.com", currentPassword: password });
    await account.verifyEmail(fresh.token);
    await expect(account.verifyEmail(fresh.token)).rejects.toSatisfy(code("TOKEN_INVALID"));
    for (const junk of ["", "short", "A".repeat(43), "x".repeat(500)]) {
      await expect(account.verifyEmail(junk)).rejects.toSatisfy(code("TOKEN_INVALID"));
    }
  });

  it("does not let a reset link verify an email, or the other way round", async () => {
    const user = await withEmail("abhi");
    const reset = await account.requestReset({ identifier: "abhi", ip: "1.1.1.1" });
    await expect(account.verifyEmail(reset!.token)).rejects.toSatisfy(code("TOKEN_INVALID"));
    const pending = await account.setEmail(user.id, { address: "new@example.com", currentPassword: password });
    await expect(account.resetPassword({ token: pending.token, newPassword })).rejects.toSatisfy(code("TOKEN_INVALID"));
  });

  it("discardToken makes a link unusable, for when the mail could not be sent", async () => {
    const user = await signUp("abhi");
    const { token } = await account.setEmail(user.id, { address: "abhi@example.com", currentPassword: password });
    await account.discardToken(token);
    await account.discardToken("junk");
    await expect(account.verifyEmail(token)).rejects.toSatisfy(code("TOKEN_INVALID"));
    expect(await M.EmailToken.countDocuments()).toBe(0);
  });
});

describe("forgot password (AC-15)", () => {
  it("makes a one hour link for a verified email, by username or by address in any casing", async () => {
    const user = await withEmail("abhi", "abhi@example.com");
    for (const identifier of ["ABHI", " abhi ", "Abhi@Example.com"]) {
      const result = await account.requestReset({ identifier, ip: "1.1.1.1" });
      expect(result).toMatchObject({ userId: user.id, email: "abhi@example.com" });
      expect(result!.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
    const row = await M.EmailToken.findOne({ purpose: "reset" }).lean();
    const minutes = (row.expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(59);
    expect(minutes).toBeLessThan(61);
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns nothing for an unknown person, an account with no email, or an email never confirmed", async () => {
    await signUp("noemail");
    const pending = await signUp("pending");
    await account.setEmail(pending.id, { address: "pending@example.com", currentPassword: password });

    const identifiers = ["ghost", "noemail", "pending", "pending@example.com", "ghost@example.com", "", "@", "  "];
    for (const [i, identifier] of identifiers.entries()) {
      // A different IP address each time, so the per IP limit does not get in the way.
      expect(await account.requestReset({ identifier, ip: `9.9.9.${i}` })).toBeNull();
    }
    expect(await M.EmailToken.countDocuments({ purpose: "reset" })).toBe(0);
  });

  it("allows 5 requests per 15 minutes from one IP address, known person or not", async () => {
    await withEmail("abhi");
    for (let i = 0; i < 5; i++) await account.requestReset({ identifier: `ghost${i}`, ip: "5.5.5.5" });
    await expect(account.requestReset({ identifier: "abhi", ip: "5.5.5.5" })).rejects.toSatisfy(code("THROTTLED"));
    await expect(account.requestReset({ identifier: "abhi", ip: "6.6.6.6" })).resolves.toBeTruthy();
  });
});

describe("resetting a password (AC-14, AC-15)", () => {
  it("sets the new password, bumps the version, and lets them sign in again", async () => {
    const user = await withEmail("abhi");
    const request = (await account.requestReset({ identifier: "abhi", ip: "1.1.1.1" }))!;
    const result = await account.resetPassword({ token: request.token, newPassword });
    expect(result.userId).toBe(user.id);

    expect((await M.User.findById(user.id).lean()).sessionVersion).toBe(1);
    await expect(login("abhi", password)).rejects.toSatisfy(code("INVALID_CREDENTIALS"));
    await expect(login("abhi", newPassword)).resolves.toMatchObject({ id: user.id, sessionVersion: 1 });
  });

  it("does not use up the link when the new password is bad", async () => {
    await withEmail("abhi");
    const { token } = (await account.requestReset({ identifier: "abhi", ip: "1.1.1.1" }))!;
    await expect(account.resetPassword({ token, newPassword: "short" })).rejects.toSatisfy(code("INVALID_PASSWORD"));
    await expect(account.resetPassword({ token, newPassword: "x".repeat(129) })).rejects.toSatisfy(code("INVALID_PASSWORD"));
    expect(await M.EmailToken.countDocuments({ purpose: "reset" })).toBe(1);
    await expect(account.resetPassword({ token, newPassword })).resolves.toBeTruthy();
  });

  it("works once, even when the link is opened twice at the same moment", async () => {
    await withEmail("abhi");
    const { token } = (await account.requestReset({ identifier: "abhi", ip: "1.1.1.1" }))!;
    const results = await Promise.allSettled([
      account.resetPassword({ token, newPassword: "first new password" }),
      account.resetPassword({ token, newPassword: "other new password" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await M.User.findOne({ username: "abhi" }).lean()).sessionVersion).toBe(1);
    await expect(account.resetPassword({ token, newPassword })).rejects.toSatisfy(code("TOKEN_INVALID"));
  });

  it("says expired for an old link and invalid for an unknown one, and changes nothing", async () => {
    const user = await withEmail("abhi");
    const { token } = (await account.requestReset({ identifier: "abhi", ip: "1.1.1.1" }))!;
    await M.EmailToken.updateOne({ purpose: "reset" }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(account.resetPassword({ token, newPassword })).rejects.toSatisfy(code("TOKEN_EXPIRED"));
    await expect(account.resetPassword({ token: "A".repeat(43), newPassword })).rejects.toSatisfy(code("TOKEN_INVALID"));
    await expect(account.resetPassword({ token: "junk", newPassword })).rejects.toSatisfy(code("TOKEN_INVALID"));
    expect((await M.User.findById(user.id).lean()).sessionVersion).toBe(0);
    await expect(login("abhi", password)).resolves.toBeTruthy();
  });
});

describe("indexes (AC-15, AC-16)", () => {
  it("builds the unique token hash index, the person and purpose index, and the expiry TTL", async () => {
    const indexes = await M.EmailToken.listIndexes();
    expect(indexes.find((i) => i.name === "tokenHash_1")?.unique).toBe(true);
    expect(indexes.some((i) => i.name === "userId_1_purpose_1")).toBe(true);
    expect(indexes.find((i) => i.name === "expiresAt_1")?.expireAfterSeconds).toBe(0);
  });
});
