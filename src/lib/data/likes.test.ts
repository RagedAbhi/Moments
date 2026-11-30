import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isDataError } from "./errors";
import { LIMITS, THROTTLE } from "./rules";

// Spec 0010: likes (AC-5, AC-6, AC-10, AC-19) and feed post data (AC-2, AC-3, AC-11, AC-17).

vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async () => undefined,
}));

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let moments: typeof import("./moments");
let echoes: typeof import("./echoes");
let likes: typeof import("./likes");
let feed: typeof import("./feed");
let M: Record<
  "Moment" | "Keepsake" | "User" | "Friendship" | "Echo" | "Notification" | "LoginAttempt",
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
  mongoose.Model<any>
>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  friends = await import("./friends");
  moments = await import("./moments");
  echoes = await import("./echoes");
  likes = await import("./likes");
  feed = await import("./feed");
  M = {
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
    User: (await import("@/models/user")).User,
    Friendship: (await import("@/models/friendship")).Friendship,
    Echo: (await import("@/models/echo")).Echo,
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
  const user = await M.User.create({ username: username.padEnd(3, "_"), displayName: username.toUpperCase(), passwordHash: "x" });
  return user._id.toString() as string;
}
async function befriend(a: string, b: string) {
  await friends.requestFriend(a, b);
  await friends.respondFriend(b, a, true);
}
const pin = (viewer: string, extra: Record<string, unknown> = {}) =>
  moments.pinMoment(viewer, { id: moments.reserveMomentId(), title: "Beach day", eventDate: "2019-07-14", ...extra });
const code = (c: string) => (e: unknown) => isDataError(e, c as never);

async function setup() {
  const a = await person("aa");
  const b = await person("bb");
  const c = await person("cc");
  await befriend(a, b);
  await befriend(a, c);
  await befriend(b, c);
  const moment = await pin(a, { companionIds: [b] });
  return { a, b, c, moment };
}

describe("setLike (AC-5, AC-6, AC-19)", () => {
  it("likes and unlikes, newest like first, and is safe to repeat", async () => {
    const { a, b, moment } = await setup();
    await likes.setLike(a, moment.id, true);
    await likes.setLike(b, moment.id, true);
    const again = await likes.setLike(b, moment.id, true);
    expect(again.liked).toBe(true);
    expect(again.likedBy.map((p) => p.id)).toEqual([b, a]);
    expect((await M.Moment.findById(moment.id).lean())!.likedByIds).toHaveLength(2);

    const off = await likes.setLike(b, moment.id, false);
    expect(off.liked).toBe(false);
    expect((await likes.setLike(b, moment.id, false)).likedBy.map((p) => p.id)).toEqual([a]);
    expect((await moments.getMoment(a, moment.id)).likedBy.map((p) => p.id)).toEqual([a]);
  });

  it("keeps a mentioned reader and a stranger out", async () => {
    const { b, c, moment } = await setup();
    const id = await echoes.reserveEchoId(b, moment.id);
    await echoes.addEcho(b, { id, momentId: moment.id, text: "hi", mentionIds: [c] });
    await expect(likes.setLike(c, moment.id, true)).rejects.toSatisfy(code("NOT_COMPANION"));
    await expect(likes.setLike(c, moment.id, false)).rejects.toSatisfy(code("NOT_COMPANION"));
    const stranger = await person("zz");
    await expect(likes.setLike(stranger, moment.id, true)).rejects.toSatisfy(code("NOT_FOUND"));
    await expect(likes.setLike(stranger, "nope", true)).rejects.toSatisfy(code("NOT_FOUND"));
  });

  it("lets a former friend remove an old like but not add one", async () => {
    const { b, moment } = await setup();
    await likes.setLike(b, moment.id, true);
    await M.Friendship.deleteMany({});
    await expect(likes.setLike(b, moment.id, true)).rejects.toSatisfy(code("CANNOT_LIKE"));
    const off = await likes.setLike(b, moment.id, false);
    expect(off.likedBy).toEqual([]);
  });

  it("reads an older Moment with no likedByIds as no likes", async () => {
    const { a, moment } = await setup();
    await M.Moment.collection.updateOne({ _id: new mongoose.Types.ObjectId(moment.id) }, { $unset: { likedByIds: "" } });
    expect((await moments.getMoment(a, moment.id)).likedBy).toEqual([]);
    expect((await likes.setLike(a, moment.id, true)).likedBy).toHaveLength(1);
  });

  it("removes likes with the Moment", async () => {
    const { a, moment } = await setup();
    await likes.setLike(a, moment.id, true);
    await moments.deleteMoment(a, moment.id);
    await expect(likes.setLike(a, moment.id, true)).rejects.toSatisfy(code("NOT_FOUND"));
  });
});

describe("like rate limit (AC-10)", () => {
  it("refuses the 61st request, and refused access checks spend nothing", async () => {
    const { a, moment } = await setup();
    for (let i = 0; i < THROTTLE.likesMax; i += 1) await likes.setLike(a, moment.id, i % 2 === 0);
    await expect(likes.setLike(a, moment.id, true)).rejects.toSatisfy(code("THROTTLED"));
    const stranger = await person("zz");
    await expect(likes.setLike(stranger, moment.id, true)).rejects.toSatisfy(code("NOT_FOUND"));
    expect(await M.LoginAttempt.countDocuments({ key: `like:${stranger}` })).toBe(0);
  });
});

describe("describePosts (AC-3, AC-11, AC-17)", () => {
  it("gives relation, count and the newest two Echoes, older first", async () => {
    const { a, b, moment } = await setup();
    for (const [who, text] of [[a, "one"], [b, "two"], [a, "three"]] as const) {
      const id = await echoes.reserveEchoId(who, moment.id);
      await echoes.addEcho(who, { id, momentId: moment.id, text });
      await new Promise((r) => setTimeout(r, 5));
    }
    const [post] = await feed.describePosts(b, [await moments.getMoment(b, moment.id)]);
    expect(post.relation).toBe("friend");
    expect(post.echoCount).toBe(3);
    expect(post.echoFull).toBe(false);
    expect(post.latestEchoes.map((e) => e.text)).toEqual(["two", "three"]);
    expect(post.latestEchoes[0].author.displayName).toBe("BB");

    await M.Friendship.deleteMany({});
    const [former] = await feed.describePosts(b, [await moments.getMoment(b, moment.id)]);
    expect(former.relation).toBe("former_friend");

    expect((await feed.latestEchoPreview(moment.id)).echoCount).toBe(3);
  });

  it("marks a mentioned person as a reader", async () => {
    const { b, c, moment } = await setup();
    const id = await echoes.reserveEchoId(b, moment.id);
    await echoes.addEcho(b, { id, momentId: moment.id, text: "hi", mentionIds: [c] });
    const [post] = await feed.describePosts(c, [await moments.getMoment(c, moment.id)]);
    expect(post.relation).toBe("reader");
  });
});

describe("page size (AC-2)", () => {
  it("pages the Hearth 10 at a time with no repeats", async () => {
    const a = await person("aa");
    for (let i = 0; i < 25; i += 1) await pin(a);
    const first = await moments.listHearth(a, null, LIMITS.feedPageSize);
    expect(first.moments).toHaveLength(10);
    const second = await moments.listHearth(a, first.nextCursor, LIMITS.feedPageSize);
    const third = await moments.listHearth(a, second.nextCursor, LIMITS.feedPageSize);
    const ids = [...first.moments, ...second.moments, ...third.moments].map((m) => m.id);
    expect(new Set(ids).size).toBe(25);
    expect(third.nextCursor).toBeNull();
  });
});

describe("setEchoLike", () => {
  async function withEcho() {
    const s = await setup();
    const id = await echoes.reserveEchoId(s.b, s.moment.id);
    await echoes.addEcho(s.b, { id, momentId: s.moment.id, text: "hi" });
    return { ...s, echoId: id };
  }

  it("likes and unlikes an Echo, newest first, safe to repeat, and shows on the Moment", async () => {
    const { a, b, moment, echoId } = await withEcho();
    await likes.setEchoLike(b, echoId, true);
    await likes.setEchoLike(a, echoId, true);
    const again = await likes.setEchoLike(a, echoId, true);
    expect(again.likedBy.map((p) => p.id)).toEqual([a, b]);
    expect((await M.Echo.findById(echoId).lean())!.likedByIds).toHaveLength(2);
    expect((await moments.getMoment(a, moment.id)).echoes[0]!.likedBy.map((p) => p.id)).toEqual([a, b]);
    expect((await likes.setEchoLike(a, echoId, false)).likedBy.map((p) => p.id)).toEqual([b]);
  });

  it("notifies the Echo's writer once per liker, never for your own like", async () => {
    const { a, b, echoId } = await withEcho();
    await likes.setEchoLike(a, echoId, true);
    await likes.setEchoLike(a, echoId, false);
    await likes.setEchoLike(a, echoId, true);
    await likes.setEchoLike(b, echoId, true);
    expect(await M.Notification.countDocuments({ type: "liked_echo", recipientId: b, actorId: a })).toBe(1);
    expect(await M.Notification.countDocuments({ type: "liked_echo", recipientId: b, actorId: b })).toBe(0);
  });

  it("keeps a mentioned reader, a stranger and a former friend out", async () => {
    const { b, c, moment, echoId } = await withEcho();
    const id2 = await echoes.reserveEchoId(b, moment.id);
    await echoes.addEcho(b, { id: id2, momentId: moment.id, text: "hi again", mentionIds: [c] });
    await expect(likes.setEchoLike(c, echoId, true)).rejects.toSatisfy(code("NOT_COMPANION"));
    const stranger = await person("zz");
    await expect(likes.setEchoLike(stranger, echoId, true)).rejects.toSatisfy(code("NOT_FOUND"));
    await expect(likes.setEchoLike(b, "nope", true)).rejects.toSatisfy(code("NOT_FOUND"));
    await likes.setEchoLike(b, echoId, true);
    await M.Friendship.deleteMany({});
    await expect(likes.setEchoLike(b, echoId, true)).rejects.toSatisfy(code("CANNOT_LIKE"));
    expect((await likes.setEchoLike(b, echoId, false)).likedBy).toEqual([]);
  });
});
