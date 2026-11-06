import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDataError } from "./errors";

let server: MongoMemoryServer;
let invites: typeof import("./invites");
let users: typeof import("./users");
let friends: typeof import("./friends");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "Invite" | "Friendship" | "Notification", mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  invites = await import("./invites");
  users = await import("./users");
  friends = await import("./friends");
  M = {
    User: (await import("@/models/user")).User,
    Invite: (await import("@/models/invite")).Invite,
    Friendship: (await import("@/models/friendship")).Friendship,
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
const signUp = (username: string, inviteToken?: string) =>
  users.createUser({ username, displayName: username.toUpperCase(), password, inviteToken });

const code = (c: string) => (e: unknown) => isDataError(e, c as never);

describe("invites (AC-11)", () => {
  it("creates a link that expires in 7 days and stores only the hash", async () => {
    const inviter = await signUp("inviter");
    const before = Date.now();
    const invite = await invites.createInvite(inviter.id);

    const row = await M.Invite.findById(invite.id).lean();
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.tokenHash).not.toContain(invite.token);
    expect(JSON.stringify(row)).not.toContain(invite.token);
    expect(row.inviterId.toString()).toBe(inviter.id);
    const days = (row.expiresAt.getTime() - before) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThan(7.01);
    expect(new Set([invite.token, (await invites.createInvite(inviter.id)).token]).size).toBe(2);
  });

  it("signing up through it creates the account and an accepted friendship with the inviter", async () => {
    const inviter = await signUp("inviter");
    const { token, id } = await invites.createInvite(inviter.id);
    expect((await invites.checkInvite(token)).inviter).toEqual({ id: inviter.id, displayName: "INVITER" });

    const newcomer = await signUp("newcomer", token);
    expect((await friends.listFriends(inviter.id)).map((f) => f.id)).toEqual([newcomer.id]);
    expect((await friends.listFriends(newcomer.id)).map((f) => f.id)).toEqual([inviter.id]);
    expect((await M.Friendship.findOne().lean()).status).toBe("accepted");

    const row = await M.Invite.findById(id).lean();
    expect(row.usedById.toString()).toBe(newcomer.id);
    expect(row.usedAt).toBeInstanceOf(Date);
  });

  it("works once: a second sign up with the same link is refused and creates nothing", async () => {
    const inviter = await signUp("inviter");
    const { token } = await invites.createInvite(inviter.id);
    await signUp("first", token);
    await expect(signUp("second", token)).rejects.toSatisfy(code("INVITE_USED"));
    await expect(invites.checkInvite(token)).rejects.toSatisfy(code("INVITE_USED"));
    expect(await M.User.countDocuments({ username: "second" })).toBe(0);
  });

  it("lets only one of two people opening it at the same moment in", async () => {
    const inviter = await signUp("inviter");
    const { token } = await invites.createInvite(inviter.id);
    const results = await Promise.allSettled([signUp("one", token), signUp("two", token)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await M.Friendship.countDocuments()).toBe(1);
  });

  it("can be cancelled by its inviter, and then says so", async () => {
    const inviter = await signUp("inviter");
    const other = await signUp("other");
    const { token, id } = await invites.createInvite(inviter.id);

    await expect(invites.cancelInvite(other.id, id)).rejects.toSatisfy(code("NOT_FOUND"));
    await invites.cancelInvite(inviter.id, id);
    await expect(invites.checkInvite(token)).rejects.toSatisfy(code("INVITE_CANCELLED"));
    await expect(signUp("late", token)).rejects.toSatisfy(code("INVITE_CANCELLED"));
    await expect(invites.cancelInvite(inviter.id, id)).rejects.toSatisfy(code("NOT_FOUND")); // already cancelled
  });

  it("cannot cancel a link that was already used", async () => {
    const inviter = await signUp("inviter");
    const { token, id } = await invites.createInvite(inviter.id);
    await signUp("newcomer", token);
    await expect(invites.cancelInvite(inviter.id, id)).rejects.toSatisfy(code("NOT_FOUND"));
  });

  it("says expired for an old link, and still sign up works without it", async () => {
    const inviter = await signUp("inviter");
    const { token, id } = await invites.createInvite(inviter.id);
    await M.Invite.updateOne({ _id: id }, { $set: { expiresAt: new Date(Date.now() - 60_000) } });

    await expect(invites.checkInvite(token)).rejects.toSatisfy(code("INVITE_EXPIRED"));
    await expect(signUp("late", token)).rejects.toSatisfy(code("INVITE_EXPIRED"));
    await expect(signUp("late")).resolves.toBeTruthy();
    expect(await M.Friendship.countDocuments()).toBe(0);
  });

  it("says invalid for a link that never existed or is not even shaped like one", async () => {
    for (const junk of ["", "short", "x".repeat(500), "not a token!!!!!!!!!!!!!!!", "A".repeat(43)]) {
      await expect(invites.checkInvite(junk)).rejects.toSatisfy(code("INVITE_INVALID"));
    }
    await expect(signUp("nobody", "A".repeat(43))).rejects.toSatisfy(code("INVITE_INVALID"));
    expect(await M.User.countDocuments()).toBe(0);
  });

  it("gives the link back when the username is taken, so a typo does not burn it", async () => {
    const inviter = await signUp("inviter");
    await signUp("taken");
    const { token, id } = await invites.createInvite(inviter.id);

    await expect(signUp("TAKEN", token)).rejects.toSatisfy(code("USERNAME_TAKEN"));
    expect((await M.Invite.findById(id).lean()).usedAt).toBeUndefined();
    await expect(signUp("fresh", token)).resolves.toBeTruthy();
  });

  it("gives the link back and leaves no account when the friendship cannot be made", async () => {
    const inviter = await signUp("inviter");
    const { token, id } = await invites.createInvite(inviter.id);
    const original = M.Friendship.create;
    M.Friendship.create = (() => Promise.reject(new Error("boom"))) as typeof original;
    try {
      await expect(signUp("newcomer", token)).rejects.toThrow("boom");
    } finally {
      M.Friendship.create = original;
    }
    expect(await M.User.countDocuments({ username: "newcomer" })).toBe(0);
    expect((await M.Invite.findById(id).lean()).usedAt).toBeUndefined();
    await expect(signUp("newcomer", token)).resolves.toBeTruthy();
  });

  it("does not touch the invite when the fields are bad", async () => {
    const inviter = await signUp("inviter");
    const { token, id } = await invites.createInvite(inviter.id);
    await expect(signUp("no", token)).rejects.toSatisfy(code("INVALID_USERNAME"));
    expect((await M.Invite.findById(id).lean()).usedAt).toBeUndefined();
  });
});

describe("indexes (AC-11, AC-16)", () => {
  it("builds the unique token hash index and a TTL 30 days after expiry", async () => {
    const indexes = await M.Invite.listIndexes();
    expect(indexes.find((i) => i.name === "tokenHash_1")?.unique).toBe(true);
    expect(indexes.find((i) => i.name === "expiresAt_1")?.expireAfterSeconds).toBe(30 * 24 * 60 * 60);
  });
});
