import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDataError } from "./errors";

// Data additions for the Circle screens (spec 0005): request count, status, canHelp, open invites, limits.

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let invites: typeof import("./invites");
let throttle: typeof import("./throttle");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "Invite" | "Friendship" | "Notification" | "LoginAttempt", mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  friends = await import("./friends");
  invites = await import("./invites");
  throttle = await import("./throttle");
  M = {
    User: (await import("@/models/user")).User,
    Invite: (await import("@/models/invite")).Invite,
    Friendship: (await import("@/models/friendship")).Friendship,
    Notification: (await import("@/models/notification")).Notification,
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

async function person(username: string, extra: Record<string, unknown> = {}) {
  const user = await M.User.create({ username, displayName: username.toUpperCase(), passwordHash: "x", ...extra });
  return user._id.toString() as string;
}

const code = (c: string) => (e: unknown) => isDataError(e, c as never);

describe("request count and status (AC-4, AC-2)", () => {
  it("counts only requests other people sent to you", async () => {
    const me = await person("mee");
    const a = await person("aaa");
    const b = await person("bbb");
    const c = await person("ccc");
    expect(await friends.countIncomingRequests(me)).toBe(0);

    await friends.requestFriend(a, me);
    await friends.requestFriend(b, me);
    await friends.requestFriend(me, c); // outgoing, not counted
    expect(await friends.countIncomingRequests(me)).toBe(2);

    await friends.respondFriend(me, a, true);
    await friends.respondFriend(me, b, false);
    expect(await friends.countIncomingRequests(me)).toBe(0);
  });

  it("reports none, sent, received and accepted from each side", async () => {
    const a = await person("aaa");
    const b = await person("bbb");
    expect(await friends.friendStatusWith(a, b)).toBe("none");

    await friends.requestFriend(a, b);
    expect(await friends.friendStatusWith(a, b)).toBe("sent");
    expect(await friends.friendStatusWith(b, a)).toBe("received");

    await friends.respondFriend(b, a, true);
    expect(await friends.friendStatusWith(a, b)).toBe("accepted");
    expect(await friends.friendStatusWith(b, a)).toBe("accepted");
  });

  it("refuses a status check against yourself or a bad id", async () => {
    const a = await person("aaa");
    await expect(friends.friendStatusWith(a, a)).rejects.toSatisfy(code("NOT_FOUND"));
    await expect(friends.friendStatusWith(a, "nope")).rejects.toSatisfy(code("NOT_FOUND"));
  });
});

describe("canHelp on the Circle (AC-9)", () => {
  it("is a flag: true unless the friend has a verified email, and never carries the address", async () => {
    const me = await person("mee");
    const noEmail = await person("noemail");
    const unverified = await person("unverified", { email: "u@example.com" });
    const verified = await person("verified", { email: "v@example.com", emailVerifiedAt: new Date() });
    for (const f of [noEmail, unverified, verified]) {
      await friends.requestFriend(f, me);
      await friends.respondFriend(me, f, true);
    }

    const list = await friends.listFriends(me);
    const byName = Object.fromEntries(list.map((f) => [f.displayName, f.canHelp]));
    expect(byName).toEqual({ NOEMAIL: true, UNVERIFIED: true, VERIFIED: false });
    expect(JSON.stringify(list)).not.toContain("example.com");
    expect(Object.keys(list[0]).sort()).toEqual(["canHelp", "displayName", "id", "username"]);
  });
});

describe("open invites (AC-6, AC-7)", () => {
  it("lists only open links, newest first, with no token or hash", async () => {
    const me = await person("mee");
    const other = await person("other");
    const first = await invites.createInvite(me);
    const second = await invites.createInvite(me);
    const cancelled = await invites.createInvite(me);
    const used = await invites.createInvite(me);
    const expired = await invites.createInvite(me);
    await invites.createInvite(other);

    await invites.cancelInvite(me, cancelled.id);
    await M.Invite.updateOne({ _id: used.id }, { $set: { usedAt: new Date() } });
    await M.Invite.updateOne({ _id: expired.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await M.Invite.updateOne({ _id: first.id }, { $set: { createdAt: new Date(Date.now() - 60_000) } });

    const list = await invites.listOpenInvites(me);
    expect(list.map((i) => i.id)).toEqual([second.id, first.id]);
    expect(Object.keys(list[0]).sort()).toEqual(["createdAt", "expiresAt", "id"]);
    const text = JSON.stringify(list);
    expect(text).not.toContain(first.token);
    expect(text).not.toMatch(/[0-9a-f]{64}/);
  });

  it("refuses a sixth open link, and frees a slot when one is cancelled, used or expired", async () => {
    const me = await person("mee");
    const made = [];
    for (let i = 0; i < 5; i++) made.push(await invites.createInvite(me));
    await expect(invites.createInvite(me)).rejects.toSatisfy(code("INVITE_LIMIT"));

    await invites.cancelInvite(me, made[0].id);
    await expect(invites.createInvite(me)).resolves.toBeTruthy();
    await expect(invites.createInvite(me)).rejects.toSatisfy(code("INVITE_LIMIT"));

    await M.Invite.updateOne({ _id: made[1].id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await M.Invite.updateOne({ _id: made[2].id }, { $set: { usedAt: new Date() } });
    await expect(invites.createInvite(me)).resolves.toBeTruthy();
    await expect(invites.createInvite(me)).resolves.toBeTruthy();
    await expect(invites.createInvite(me)).rejects.toSatisfy(code("INVITE_LIMIT"));
  });

  it("counts each person's links separately", async () => {
    const a = await person("aaa");
    const b = await person("bbb");
    for (let i = 0; i < 5; i++) await invites.createInvite(a);
    await expect(invites.createInvite(b)).resolves.toBeTruthy();
  });

  it("does not let someone else cancel your link, and cancelling shows the reason", async () => {
    const me = await person("mee");
    const other = await person("other");
    const { id, token } = await invites.createInvite(me);
    await expect(invites.cancelInvite(other, id)).rejects.toSatisfy(code("NOT_FOUND"));
    await invites.cancelInvite(me, id);
    await expect(invites.checkInvite(token)).rejects.toSatisfy(code("INVITE_CANCELLED"));
  });

  it("builds the inviter and expiry index", async () => {
    const indexes = await M.Invite.listIndexes();
    expect(indexes.some((i) => JSON.stringify(i.key) === JSON.stringify({ inviterId: 1, expiresAt: -1 }))).toBe(true);
  });
});

describe("lookup and request limits (AC-2, AC-3)", () => {
  it("allows 30 lookups and refuses the 31st, per person", async () => {
    const me = await person("mee");
    const other = await person("other");
    for (let i = 0; i < 30; i++) await throttle.consumeRate(throttle.lookupKey(me), 30);
    await expect(throttle.consumeRate(throttle.lookupKey(me), 30)).rejects.toSatisfy(code("THROTTLED"));
    await expect(throttle.consumeRate(throttle.lookupKey(other), 30)).resolves.toBeUndefined();
  });

  it("allows 10 requests and refuses the 11th, kept apart from lookups", async () => {
    const me = await person("mee");
    for (let i = 0; i < 10; i++) await throttle.consumeRate(throttle.requestKey(me), 10);
    await expect(throttle.consumeRate(throttle.requestKey(me), 10)).rejects.toSatisfy(code("THROTTLED"));
    await expect(throttle.consumeRate(throttle.lookupKey(me), 30)).resolves.toBeUndefined();
  });
});
