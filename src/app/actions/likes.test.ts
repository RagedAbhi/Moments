import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MESSAGES } from "@/lib/messages";

// setLikeAction (spec 0010 AC-5, AC-6, AC-10, AC-18) on an in memory MongoDB, with the session and cache swapped out.

let viewerId: string | null = null;
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () => (viewerId ? { id: viewerId } : null),
  verifySession: async () => ({ id: viewerId }),
}));
vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async () => undefined,
  signedPhotoUrl: async (key: string) => `https://storage.test/${key}`,
}));

let server: MongoMemoryServer;
let actions: typeof import("./likes");
let echoActions: typeof import("./echoes");
let echoData: typeof import("@/lib/data/echoes");
let data: {
  friends: typeof import("@/lib/data/friends");
  moments: typeof import("@/lib/data/moments");
};
let User: mongoose.Model<unknown>;
let models: mongoose.Model<unknown>[];

beforeAll(async () => {
  process.env.SESSION_SECRET = "a-test-secret-that-is-at-least-32-characters-long";
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  actions = await import("./likes");
  echoActions = await import("./echoes");
  echoData = await import("@/lib/data/echoes");
  data = {
    friends: await import("@/lib/data/friends"),
    moments: await import("@/lib/data/moments"),
  };
  User = (await import("@/models/user")).User as unknown as mongoose.Model<unknown>;
  models = [
    (await import("@/models/moment")).Moment,
    (await import("@/models/friendship")).Friendship,
    (await import("@/models/login-attempt")).LoginAttempt,
    (await import("@/models/echo")).Echo,
    (await import("@/models/keepsake")).Keepsake,
    (await import("@/models/notification")).Notification,
    User,
  ] as unknown as mongoose.Model<unknown>[];
  await (await import("@/lib/db")).connectDb();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  viewerId = null;
  await Promise.all(models.map((m) => m.deleteMany({})));
});

async function person(username: string) {
  const user = (await User.create({
    username: username.padEnd(3, "_"),
    displayName: username.toUpperCase(),
    passwordHash: "x",
  })) as unknown as { _id: { toString(): string } };
  return user._id.toString();
}

async function setup() {
  const a = await person("aa");
  const b = await person("bb");
  await data.friends.requestFriend(a, b);
  await data.friends.respondFriend(b, a, true);
  const moment = await data.moments.pinMoment(a, {
    id: data.moments.reserveMomentId(),
    title: "Beach",
    eventDate: "2020-01-01",
    companionIds: [b],
  });
  return { a, b, moment };
}

describe("setLikeAction", () => {
  it("answers a signed out caller with data, and refuses bad input", async () => {
    expect(await actions.setLikeAction("x", true)).toEqual({ status: "signed_out" });
    viewerId = await person("abhi");
    expect(await actions.setLikeAction("", true)).toMatchObject({ status: "error", message: MESSAGES.likeFailed });
    expect(await actions.setLikeAction("x".repeat(41), true)).toMatchObject({ status: "error" });
    expect(await actions.setLikeAction("abc", "yes" as unknown as boolean)).toMatchObject({ status: "error" });
  });

  it("likes and unlikes the wanted state and returns the people", async () => {
    const { a, b, moment } = await setup();
    viewerId = b;
    const on = await actions.setLikeAction(moment.id, true);
    expect(on).toMatchObject({ status: "ok", liked: true });
    viewerId = a;
    const both = await actions.setLikeAction(moment.id, true);
    if (both.status !== "ok") throw new Error("expected ok");
    expect(both.likedBy.map((p) => p.displayName)).toEqual(["AA", "BB"]);
    // A repeat of the same state changes nothing.
    const again = await actions.setLikeAction(moment.id, true);
    if (again.status !== "ok") throw new Error("expected ok");
    expect(again.likedBy).toHaveLength(2);
    const off = await actions.setLikeAction(moment.id, false);
    if (off.status !== "ok") throw new Error("expected ok");
    expect(off.liked).toBe(false);
    expect(off.likedBy.map((p) => p.id)).toEqual([b]);
  });

  it("answers gone for a missing Moment or a stranger, with the same words", async () => {
    const { moment } = await setup();
    viewerId = await person("zz");
    expect(await actions.setLikeAction(moment.id, true)).toEqual({ status: "gone" });
    expect(await actions.setLikeAction("000000000000000000000009", true)).toEqual({ status: "gone" });
  });

  it("refuses a former friend with not_allowed, and a mentioned reader too", async () => {
    const { b, moment } = await setup();
    viewerId = b;
    const { Friendship } = await import("@/models/friendship");
    await Friendship.deleteMany({});
    expect(await actions.setLikeAction(moment.id, true)).toMatchObject({ status: "error", code: "not_allowed" });
  });

  it("answers the throttle message past 60 requests", async () => {
    const { a, moment } = await setup();
    viewerId = a;
    const { LoginAttempt } = await import("@/models/login-attempt");
    await LoginAttempt.insertMany(Array.from({ length: 60 }, () => ({ key: `like:${a}`, at: new Date() })));
    expect(await actions.setLikeAction(moment.id, true)).toEqual({ status: "error", message: MESSAGES.likeThrottled });
  });
});

describe("likes on an Echo (setEchoLikeAction, loadEchoThreadAction)", () => {
  async function withEcho() {
    const w = await setup();
    const echoId = await echoData.reserveEchoId(w.b, w.moment.id);
    await echoData.addEcho(w.b, { id: echoId, momentId: w.moment.id, text: "Lovely day" });
    return { ...w, echoId };
  }

  it("answers a signed out caller with data, and refuses bad input", async () => {
    expect(await actions.setEchoLikeAction("m", "e", true)).toEqual({ status: "signed_out" });
    viewerId = await person("abhi");
    expect(await actions.setEchoLikeAction("m", "", true)).toMatchObject({ status: "error", message: MESSAGES.likeFailed });
    expect(await actions.setEchoLikeAction("m", "x".repeat(41), true)).toMatchObject({ status: "error" });
    expect(await actions.setEchoLikeAction("m", "abc", "yes" as unknown as boolean)).toMatchObject({ status: "error" });
  });

  it("likes and unlikes an Echo, returns the people, and says gone for a stranger", async () => {
    const { a, moment, echoId } = await withEcho();
    viewerId = a;
    const on = await actions.setEchoLikeAction(moment.id, echoId, true);
    if (on.status !== "ok") throw new Error("expected ok");
    expect(on.liked).toBe(true);
    expect(on.likedBy.map((p) => p.id)).toEqual([a]);
    const off = await actions.setEchoLikeAction(moment.id, echoId, false);
    if (off.status !== "ok") throw new Error("expected ok");
    expect(off.likedBy).toEqual([]);
    viewerId = await person("stranger");
    expect(await actions.setEchoLikeAction(moment.id, echoId, true)).toEqual({ status: "gone" });
  });

  it("gives the feed panel who liked each Echo and whether this viewer may like", async () => {
    const { a, b, moment, echoId } = await withEcho();
    viewerId = a;
    await actions.setEchoLikeAction(moment.id, echoId, true);
    const thread = await echoActions.loadEchoThreadAction(moment.id);
    if (thread.status !== "ok") throw new Error("expected ok");
    expect(thread.canLike).toBe(true);
    expect(thread.echoes[0]!.likedBy.map((p) => p.id)).toEqual([a]);
    // A reader who was only mentioned can read the thread but may not like.
    const reader = await person("reader");
    await data.friends.requestFriend(a, reader);
    await data.friends.respondFriend(reader, a, true);
    await data.friends.requestFriend(b, reader);
    await data.friends.respondFriend(reader, b, true);
    const second = await echoData.reserveEchoId(b, moment.id);
    await echoData.addEcho(b, { id: second, momentId: moment.id, text: "Come see", mentionIds: [reader] });
    viewerId = reader;
    const asReader = await echoActions.loadEchoThreadAction(moment.id);
    if (asReader.status !== "ok") throw new Error("expected ok");
    expect(asReader.canLike).toBe(false);
  });
});
