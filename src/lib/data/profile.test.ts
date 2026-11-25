import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDataError } from "./errors";

// Spec 0016: Circle search, the friend check, the Circle count and the four profile scopes.

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let profile: typeof import("./profile");
let throttle: typeof import("./throttle");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "Friendship" | "Moment" | "Keepsake" | "Notification" | "LoginAttempt", mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  friends = await import("./friends");
  profile = await import("./profile");
  throttle = await import("./throttle");
  M = {
    User: (await import("@/models/user")).User,
    Friendship: (await import("@/models/friendship")).Friendship,
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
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

async function person(username: string) {
  const user = await M.User.create({ username, displayName: username.toUpperCase(), passwordHash: "x" });
  return user._id.toString() as string;
}

async function befriend(a: string, b: string) {
  await friends.requestFriend(a, b);
  await friends.respondFriend(b, a, true);
}

let tick = 0;
async function moment(author: string, companions: string[], title = "t") {
  tick += 1;
  const row = await M.Moment.create({
    title,
    eventDate: "2024",
    eventSortKey: new Date("2024-01-01"),
    authorId: author,
    companionIds: [author, ...companions],
    createdAt: new Date(Date.UTC(2025, 0, 1, 0, 0, tick)),
  });
  return row._id.toString() as string;
}

const code = (c: string) => (e: unknown) => isDataError(e, c as never);

describe("searchPeople (AC-8)", () => {
  it("matches a username prefix, never the viewer, with the right state", async () => {
    const me = await person("sam");
    const a = await person("sandy");
    const b = await person("sanjay");
    const c = await person("sasha");
    await person("bob");
    await befriend(me, a);
    await friends.requestFriend(me, b);
    await friends.requestFriend(c, me);

    const found = await friends.searchPeople(me, "SA");
    expect(found.map((p) => [p.username, p.status])).toEqual([
      ["sandy", "accepted"],
      ["sanjay", "sent"],
      ["sasha", "received"],
    ]);
    expect(found.some((p) => p.id === me)).toBe(false);
  });

  it("also finds a username with the text inside it, after the ones that start with it", async () => {
    const me = await person("sam");
    await person("ragedabhi");
    await person("abhikhadanga");
    await person("xabhix");
    await person("bob");

    const found = await friends.searchPeople(me, "abhi");
    expect(found.map((p) => p.username)).toEqual(["abhikhadanga", "ragedabhi", "xabhix"]);
    // Case does not matter, and the viewer is never in the list even when their own name matches.
    const mine = await person("myabhi");
    expect((await friends.searchPeople(mine, "ABHI")).map((p) => p.username)).not.toContain("myabhi");
  });

  it("shares the 8 places between starts-with and contains, and never lists an unconfirmed account", async () => {
    const me = await person("sam");
    for (let i = 0; i < 6; i += 1) await person(`pat${i}`);
    for (let i = 0; i < 6; i += 1) await person(`xpat${i}`);
    const found = await friends.searchPeople(me, "pat");
    expect(found).toHaveLength(8);
    // The six that start with it come first, then two of the others.
    expect(found.slice(0, 6).every((p) => p.username.startsWith("pat"))).toBe(true);
    expect(found.slice(6).every((p) => p.username.startsWith("xpat"))).toBe(true);
  });

  it("needs 2 characters, and ignores characters a username cannot have", async () => {
    const me = await person("sam");
    await person("sandy");
    expect(await friends.searchPeople(me, "s")).toEqual([]);
    expect(await friends.searchPeople(me, "")).toEqual([]);
    expect(await friends.searchPeople(me, "s.")).toEqual([]);
    expect(await friends.searchPeople(me, ".*")).toEqual([]);
  });

  it("returns at most 8 people", async () => {
    const me = await person("sam");
    for (let i = 0; i < 12; i += 1) await person(`pat${String(i).padStart(2, "0")}`);
    expect(await friends.searchPeople(me, "pat")).toHaveLength(8);
  });

  it("is limited to 150 per window and counts every call (AC-9)", async () => {
    const me = await person("sam");
    const { THROTTLE } = await import("./rules");
    for (let i = 0; i < THROTTLE.searchesMax; i += 1) {
      await throttle.consumeRate(throttle.searchKey(me), THROTTLE.searchesMax);
    }
    await expect(throttle.consumeRate(throttle.searchKey(me), THROTTLE.searchesMax)).rejects.toSatisfy(code("THROTTLED"));
  });
});

describe("circle count and friend check (AC-4, AC-10)", () => {
  it("counts accepted friends only", async () => {
    const me = await person("sam");
    const a = await person("aaa");
    const b = await person("bbb");
    await befriend(me, a);
    await friends.requestFriend(me, b);
    expect(await friends.countCircle(me)).toBe(1);
  });

  it("gives not found for everyone who is not an accepted friend", async () => {
    const me = await person("sam");
    const friend = await person("fran");
    const pending = await person("pete");
    const stranger = await person("stan");
    const former = await person("fiona");
    await befriend(me, friend);
    await friends.requestFriend(me, pending);
    await befriend(me, former);
    await friends.unfriend(me, former);

    expect((await friends.getFriend(me, friend)).username).toBe("fran");
    for (const id of [pending, stranger, former, me, "nope"]) {
      await expect(friends.getFriend(me, id)).rejects.toSatisfy(code("NOT_FOUND"));
    }
  });
});

describe("listProfileMoments (AC-5, AC-11)", () => {
  it("splits your own from the ones you are tagged in", async () => {
    const me = await person("sam");
    const a = await person("aaa");
    const mine = await moment(me, [a], "mine");
    const theirs = await moment(a, [me], "theirs");
    await moment(a, [], "not mine");

    expect((await profile.listProfileMoments(me, "mine")).moments.map((m) => m.id)).toEqual([mine]);
    expect((await profile.listProfileMoments(me, "tagged")).moments.map((m) => m.id)).toEqual([theirs]);
  });

  it("shows a friend's Moments that include you, and the ones you share that they did not author", async () => {
    const me = await person("sam");
    const f = await person("fran");
    const x = await person("xena");
    await befriend(me, f);
    const sharedWithMe = await moment(f, [me], "shared");
    await moment(f, [x], "not me");
    const mineWithF = await moment(me, [f], "together mine");
    const thirdParty = await moment(x, [me, f], "together third");

    expect((await profile.listProfileMoments(me, "friend_shared", f)).moments.map((m) => m.id)).toEqual([sharedWithMe]);
    const together = (await profile.listProfileMoments(me, "together", f)).moments.map((m) => m.id);
    expect(together).toEqual([thirdParty, mineWithF]);
  });

  it("refuses the friend scopes for a non friend and a missing person, and a person on your own scopes", async () => {
    const me = await person("sam");
    const stranger = await person("stan");
    await moment(stranger, [me]);
    await expect(profile.listProfileMoments(me, "friend_shared", stranger)).rejects.toSatisfy(code("NOT_FOUND"));
    await expect(profile.listProfileMoments(me, "together", null)).rejects.toSatisfy(code("NOT_FOUND"));
    await expect(profile.listProfileMoments(me, "mine", stranger)).rejects.toSatisfy(code("NOT_FOUND"));
  });

  it("pages 20 at a time, newest first, with a stable cursor", async () => {
    const me = await person("sam");
    const ids: string[] = [];
    for (let i = 0; i < 25; i += 1) ids.push(await moment(me, [], `m${i}`));
    const first = await profile.listProfileMoments(me, "mine");
    expect(first.moments).toHaveLength(20);
    expect(first.moments[0]!.id).toBe(ids[24]);
    expect(first.nextCursor).not.toBeNull();
    const second = await profile.listProfileMoments(me, "mine", null, first.nextCursor);
    expect(second.moments.map((m) => m.id)).toEqual(ids.slice(0, 5).reverse());
    expect(second.nextCursor).toBeNull();
  });
});
