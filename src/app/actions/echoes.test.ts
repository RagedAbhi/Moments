import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { MESSAGES } from "@/lib/messages";

// Echo actions (spec 0009) on an in memory MongoDB, with the session, storage and cache swapped out.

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
let actions: typeof import("./echoes");
let data: {
  friends: typeof import("@/lib/data/friends");
  moments: typeof import("@/lib/data/moments");
  echoes: typeof import("@/lib/data/echoes");
};
let M: Record<
  | "User"
  | "Moment"
  | "Keepsake"
  | "Friendship"
  | "Echo"
  | "Notification"
  | "LoginAttempt",
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
  mongoose.Model<any>
>;

beforeAll(async () => {
  process.env.SESSION_SECRET =
    "a-test-secret-that-is-at-least-32-characters-long";
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  actions = await import("./echoes");
  data = {
    friends: await import("@/lib/data/friends"),
    moments: await import("@/lib/data/moments"),
    echoes: await import("@/lib/data/echoes"),
  };
  M = {
    User: (await import("@/models/user")).User,
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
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
  viewerId = null;
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
});

async function person(username: string) {
  const user = await M.User.create({
    username: username.padEnd(3, "_"),
    displayName: username.toUpperCase(),
    passwordHash: "x",
  });
  return user._id.toString() as string;
}
async function befriend(a: string, b: string) {
  await data.friends.requestFriend(a, b);
  await data.friends.respondFriend(b, a, true);
}

/** a authored the Moment, b is a Companion, c and d are friends of both and not in the Moment. */
async function setup() {
  const a = await person("aa");
  const b = await person("bb");
  const c = await person("cc");
  const d = await person("dd");
  for (const [x, y] of [
    [a, b],
    [a, c],
    [a, d],
    [b, c],
    [b, d],
  ]) {
    await befriend(x, y);
  }
  const moment = await data.moments.pinMoment(a, {
    id: data.moments.reserveMomentId(),
    title: "Beach day",
    eventDate: "2019-07-14",
    companionIds: [b],
  });
  return { a, b, c, d, moment };
}

const body = (
  momentId: string,
  id: string,
  over: Record<string, unknown> = {},
) => ({
  momentId,
  id,
  text: "I remember the rain",
  mentionIds: [] as string[],
  ...over,
});

describe("addEchoAction", () => {
  it("answers a signed out caller with data, not a redirect", async () => {
    const { moment } = await setup();
    expect(await actions.addEchoAction(body(moment.id, "x"))).toEqual({
      status: "signed_out",
    });
  });

  it("saves the Echo, hands back a fresh id, and the mentioned friend can then read the Moment", async () => {
    const { b, c, moment } = await setup();
    viewerId = b;
    const id = await data.echoes.reserveEchoId(b, moment.id);
    const result = await actions.addEchoAction(
      body(moment.id, id, { mentionIds: [c] }),
    );
    expect(result).toMatchObject({ status: "ok" });
    if (result.status !== "ok") return;
    expect(result.nextId).toBeTruthy();
    expect(result.nextId).not.toBe(id);
    expect((await data.moments.getMoment(c, moment.id)).echoes).toHaveLength(1);
  });

  it("asks for words and refuses text that is too long, after trimming", async () => {
    const { b, moment } = await setup();
    viewerId = b;
    const id = await data.echoes.reserveEchoId(b, moment.id);
    expect(
      await actions.addEchoAction(body(moment.id, id, { text: "   " })),
    ).toMatchObject({
      status: "error",
      message: MESSAGES.echoNeedsWords,
    });
    expect(
      await actions.addEchoAction(
        body(moment.id, id, { text: "x".repeat(2001) }),
      ),
    ).toMatchObject({
      status: "error",
      message: MESSAGES.echoTooLong,
    });
    // Spaces around the words do not count against the limit.
    expect(
      await actions.addEchoAction(
        body(moment.id, id, { text: `  ${"x".repeat(2000)}  ` }),
      ),
    ).toMatchObject({ status: "ok" });
  });

  it("makes one Echo for a repeat share, even at the rate limit", async () => {
    const { b, moment } = await setup();
    viewerId = b;
    const id = await data.echoes.reserveEchoId(b, moment.id);
    const first = await actions.addEchoAction(body(moment.id, id));
    const again = await actions.addEchoAction(body(moment.id, id));
    expect(first.status).toBe("ok");
    expect(again.status).toBe("ok");
    expect(await M.Echo.countDocuments()).toBe(1);

    // Fill the allowance: a repeat of the saved Echo still succeeds.
    for (let i = 0; i < 25; i += 1)
      await M.LoginAttempt.create({ key: `echo:${b}`, at: new Date() });
    expect(await actions.addEchoAction(body(moment.id, id))).toMatchObject({
      status: "ok",
    });
    expect(await M.Echo.countDocuments()).toBe(1);
  });

  it("refuses a used id with different words and saves nothing new", async () => {
    const { b, moment } = await setup();
    viewerId = b;
    const id = await data.echoes.reserveEchoId(b, moment.id);
    await actions.addEchoAction(body(moment.id, id));
    expect(
      await actions.addEchoAction(
        body(moment.id, id, { text: "something else" }),
      ),
    ).toMatchObject({
      status: "error",
      message: MESSAGES.echoAlreadyAdded,
    });
    expect(await M.Echo.countDocuments()).toBe(1);
  });

  it("names the people who can no longer be mentioned, and saves nothing", async () => {
    const { b, moment } = await setup();
    viewerId = b;
    const stranger = await person("zz");
    const id = await data.echoes.reserveEchoId(b, moment.id);
    const result = await actions.addEchoAction(
      body(moment.id, id, { mentionIds: [stranger] }),
    );
    expect(result).toMatchObject({
      status: "error",
      message: MESSAGES.echoCannotMention,
      badPeople: [stranger],
    });
    expect(await M.Echo.countDocuments()).toBe(0);
  });

  it("refuses more than 10 mentions with a message", async () => {
    const { b, moment } = await setup();
    viewerId = b;
    const id = await data.echoes.reserveEchoId(b, moment.id);
    const many = Array.from({ length: 11 }, (_, i) => `id${i}`);
    expect(
      await actions.addEchoAction(body(moment.id, id, { mentionIds: many })),
    ).toMatchObject({
      status: "error",
      message: MESSAGES.echoTooManyMentions,
    });
  });

  it("refuses a mentioned reader, a former friend of the author, and the cap", async () => {
    const { a, b, c, moment } = await setup();
    viewerId = b;
    const id = await data.echoes.reserveEchoId(b, moment.id);
    await actions.addEchoAction(body(moment.id, id, { mentionIds: [c] }));

    viewerId = c;
    expect(
      await actions.addEchoAction(body(moment.id, "000000000000000000000001")),
    ).toMatchObject({
      status: "error",
      message: MESSAGES.echoCannotAdd,
    });

    viewerId = b;
    await data.friends.unfriend(a, b);
    expect(
      await actions.addEchoAction(body(moment.id, "000000000000000000000002")),
    ).toMatchObject({
      status: "error",
      message: MESSAGES.echoCannotAdd,
    });
    await befriend(a, b);

    const rows = Array.from({ length: 100 }, () => ({
      momentId: new mongoose.Types.ObjectId(moment.id),
      authorId: new mongoose.Types.ObjectId(a),
      text: "x",
      mentionIds: [],
    }));
    await M.Echo.insertMany(rows);
    expect(
      await actions.addEchoAction(body(moment.id, "000000000000000000000003")),
    ).toMatchObject({
      status: "error",
      message: MESSAGES.echoFull,
    });
  });

  it("says when the allowance is used up", async () => {
    const { b, moment } = await setup();
    viewerId = b;
    for (let i = 0; i < 20; i += 1)
      await M.LoginAttempt.create({ key: `echo:${b}`, at: new Date() });
    const id = await data.echoes.reserveEchoId(b, moment.id);
    expect(await actions.addEchoAction(body(moment.id, id))).toMatchObject({
      status: "error",
      message: MESSAGES.echoThrottled,
    });
  });

  it("answers gone for a Moment the person cannot read, and leaks nothing (spec 0010 AC-18)", async () => {
    const { moment } = await setup();
    viewerId = await person("zz");
    const result = await actions.addEchoAction(
      body(moment.id, "000000000000000000000009"),
    );
    expect(result).toEqual({ status: "gone" });
  });

  it("returns the new count and the latest two Echoes with the next id (spec 0010 AC-15)", async () => {
    const { b, moment } = await setup();
    viewerId = b;
    const id = await data.echoes.reserveEchoId(b, moment.id);
    const result = await actions.addEchoAction(body(moment.id, id));
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.preview.echoCount).toBe(1);
    expect(result.preview.latestEchoes.map((e) => e.id)).toEqual([id]);
    expect(result.nextId).toBeTruthy();
  });
});

describe("prepareEchoAction (spec 0010 AC-13)", () => {
  it("gives a fresh id and the people to mention only to someone who may add", async () => {
    const { b, c, moment } = await setup();
    viewerId = b;
    const ready = await actions.prepareEchoAction(moment.id);
    if (ready.status !== "ok") throw new Error("expected ok");
    expect(ready.echoId).toMatch(/^[0-9a-f]{24}$/);
    expect(ready.people.map((p) => p.id)).toContain(c);

    viewerId = c;
    const id = await data.echoes.reserveEchoId(b, moment.id);
    await data.echoes.addEcho(b, { id, momentId: moment.id, text: "hi", mentionIds: [c] });
    expect((await actions.prepareEchoAction(moment.id)).status).toBe("error");

    viewerId = await person("zz");
    expect(await actions.prepareEchoAction(moment.id)).toEqual({ status: "gone" });
    viewerId = null;
    expect(await actions.prepareEchoAction(moment.id)).toEqual({ status: "signed_out" });
  });
});

describe("deleteEchoAction", () => {
  it("answers a signed out caller with data", async () => {
    expect(await actions.deleteEchoAction("a", "b")).toEqual({
      status: "signed_out",
    });
  });

  it("lets the Echo's author and the Moment's author delete, and nobody else", async () => {
    const { a, b, c, moment } = await setup();
    viewerId = b;
    const id = await data.echoes.reserveEchoId(b, moment.id);
    await actions.addEchoAction(body(moment.id, id, { mentionIds: [c] }));

    viewerId = c;
    expect(await actions.deleteEchoAction(moment.id, id)).toMatchObject({
      status: "error",
      message: MESSAGES.echoDeleteFailed,
    });
    expect(await M.Echo.countDocuments()).toBe(1);

    viewerId = a;
    expect(await actions.deleteEchoAction(moment.id, id)).toEqual({
      status: "ok",
    });
    expect(await M.Echo.countDocuments()).toBe(0);
  });

  it("refuses an Echo that is not on the Moment named", async () => {
    const { a, b, moment } = await setup();
    const other = await data.moments.pinMoment(a, {
      id: data.moments.reserveMomentId(),
      title: "Other",
      eventDate: "2020",
      companionIds: [b],
    });
    viewerId = b;
    const id = await data.echoes.reserveEchoId(b, moment.id);
    await actions.addEchoAction(body(moment.id, id));
    expect(await actions.deleteEchoAction(other.id, id)).toMatchObject({
      status: "error",
    });
    expect(await M.Echo.countDocuments()).toBe(1);
  });
});

describe("loadMoreMentionedAction", () => {
  it("answers a signed out caller with data and a bad cursor with a message", async () => {
    expect(await actions.loadMoreMentionedAction("x")).toEqual({
      status: "signed_out",
    });
    viewerId = await person("abhi");
    expect(await actions.loadMoreMentionedAction("garbage")).toMatchObject({
      status: "error",
    });
    expect(await actions.loadMoreMentionedAction("")).toMatchObject({
      status: "error",
    });
  });

  it("returns only Moments the viewer was mentioned in and is not a Companion of", async () => {
    const { b, c, moment } = await setup();
    viewerId = b;
    const id = await data.echoes.reserveEchoId(b, moment.id);
    await actions.addEchoAction(body(moment.id, id, { mentionIds: [c] }));

    const hearth = await import("@/lib/hearth");
    const page = await hearth.listMentionedPosts(c);
    expect(page.posts.map((post) => post.id)).toEqual([moment.id]);
    expect(page.posts[0].relation).toBe("reader");
    // The author and Companions get nothing here: they are in the Hearth already.
    expect((await hearth.listMentionedPosts(b)).posts).toEqual([]);
  });
});
