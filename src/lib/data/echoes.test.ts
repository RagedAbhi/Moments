import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { isDataError } from "./errors";
import { LIMITS, THROTTLE } from "./rules";

// Spec 0009: who may add an Echo, the cap, the rate limit, the repeat share lookup, mention sorting,
// the mention picker list and removal by the Moment's author.

vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async () => undefined,
}));

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let moments: typeof import("./moments");
let echoes: typeof import("./echoes");
let M: Record<
  | "Moment"
  | "Keepsake"
  | "User"
  | "Friendship"
  | "Echo"
  | "Notification"
  | "LoginAttempt",
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
  mongoose.Model<any>
>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  friends = await import("./friends");
  moments = await import("./moments");
  echoes = await import("./echoes");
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
  const user = await M.User.create({
    username: username.padEnd(3, "_"),
    displayName: username.toUpperCase(),
    passwordHash: "x",
  });
  return user._id.toString() as string;
}

async function befriend(a: string, b: string) {
  await friends.requestFriend(a, b);
  await friends.respondFriend(b, a, true);
}

const pin = (viewer: string, extra: Record<string, unknown> = {}) =>
  moments.pinMoment(viewer, {
    id: moments.reserveMomentId(),
    title: "Beach day",
    eventDate: "2019-07-14",
    ...extra,
  });

async function echo(
  viewer: string,
  momentId: string,
  extra: Record<string, unknown> = {},
) {
  const id = await echoes.reserveEchoId(viewer, momentId);
  return echoes.addEcho(viewer, {
    id,
    momentId,
    text: "I remember the rain",
    ...extra,
  });
}

const code = (c: string) => (e: unknown) => isDataError(e, c as never);

/** a (author) is friends with b, c and d. b is a Companion. c and d are friends of both a and b. */
async function setup() {
  const a = await person("aa");
  const b = await person("bb");
  const c = await person("cc");
  const d = await person("dd");
  await befriend(a, b);
  await befriend(a, c);
  await befriend(a, d);
  await befriend(b, c);
  await befriend(b, d);
  const moment = await pin(a, { companionIds: [b] });
  return { a, b, c, d, moment };
}

describe("who may add an Echo (AC-3, AC-14)", () => {
  it("lets the author and a Companion who is the author's friend add", async () => {
    const { a, b, moment } = await setup();
    expect(await echoes.echoAccess(a, moment.id)).toBe("can_add");
    expect(await echoes.echoAccess(b, moment.id)).toBe("can_add");
    await expect(echo(b, moment.id)).resolves.toMatchObject({
      text: "I remember the rain",
    });
  });

  it("keeps a mentioned reader out, and tells a stranger nothing", async () => {
    const { a, b, c, moment } = await setup();
    await echo(b, moment.id, { mentionIds: [c] });
    expect(await echoes.echoAccess(c, moment.id)).toBe("reader_only");
    await expect(echoes.reserveEchoId(c, moment.id)).rejects.toSatisfy(
      code("NOT_COMPANION"),
    );
    const stranger = await person("zz");
    await expect(echoes.echoAccess(stranger, moment.id)).rejects.toSatisfy(
      code("NOT_FOUND"),
    );
    expect(a).toBeTruthy();
  });

  it("lets a former friend of the author keep reading but not add, and add again after becoming friends", async () => {
    const { a, b, moment } = await setup();
    await echo(b, moment.id);
    await friends.unfriend(a, b);

    expect(await echoes.echoAccess(b, moment.id)).toBe("not_friend_of_author");
    await expect(echoes.reserveEchoId(b, moment.id)).rejects.toSatisfy(
      code("CANNOT_ADD_ECHO"),
    );
    await expect(echo(b, moment.id)).rejects.toSatisfy(code("CANNOT_ADD_ECHO"));
    // Still reads the Moment and their earlier Echo stays.
    const detail = await moments.getMoment(b, moment.id);
    expect(detail.echoes).toHaveLength(1);

    await befriend(a, b);
    expect(await echoes.echoAccess(b, moment.id)).toBe("can_add");
  });

  it("also blocks the Companion who did the unfriending", async () => {
    const { a, b, moment } = await setup();
    await friends.unfriend(b, a);
    expect(await echoes.echoAccess(b, moment.id)).toBe("not_friend_of_author");
  });
});

describe("the cap and the rate limit (AC-12, AC-13)", () => {
  it("refuses another Echo once a Moment holds 100, and says so for the screen", async () => {
    const { a, b, moment } = await setup();
    const rows = Array.from({ length: LIMITS.echoesPerMomentMax }, () => ({
      momentId: new Types.ObjectId(moment.id),
      authorId: new Types.ObjectId(a),
      text: "x",
      mentionIds: [],
    }));
    await M.Echo.insertMany(rows);

    expect(await echoes.echoAccess(b, moment.id)).toBe("full");
    await expect(echoes.reserveEchoId(b, moment.id)).rejects.toSatisfy(
      code("ECHO_LIMIT"),
    );
  });

  it("refuses the 21st Echo in 15 minutes, and a refused share does not spend the allowance", async () => {
    const { b, c, moment } = await setup();
    for (let i = 0; i < THROTTLE.echoesMax - 1; i += 1)
      await echo(b, moment.id);
    // A mention who is not a friend of both is refused before the allowance is spent.
    await expect(
      echo(b, moment.id, { mentionIds: [new Types.ObjectId().toString()] }),
    ).rejects.toSatisfy(code("NOT_A_FRIEND"));
    await expect(echo(b, moment.id, { mentionIds: [c] })).resolves.toBeTruthy();
    await expect(echo(b, moment.id)).rejects.toSatisfy(code("THROTTLED"));
  });
});

describe("a repeat share (AC-4)", () => {
  it("finds an Echo this person already saved under that id, and nobody else's", async () => {
    const { a, b, moment } = await setup();
    const saved = await echo(b, moment.id);

    expect(await echoes.findOwnEcho(b, moment.id, saved.id)).toMatchObject({
      id: saved.id,
      text: "I remember the rain",
    });
    expect(await echoes.findOwnEcho(a, moment.id, saved.id)).toBeNull();
    const other = await pin(a, { companionIds: [b] });
    expect(await echoes.findOwnEcho(b, other.id, saved.id)).toBeNull();
    expect(await echoes.findOwnEcho(b, moment.id, "nope")).toBeNull();
  });

  it("calls a reused id ECHO_EXISTS, and keeps empty words as INVALID_ECHO", async () => {
    const { b, moment } = await setup();
    const saved = await echo(b, moment.id);
    await expect(
      echoes.addEcho(b, { id: saved.id, momentId: moment.id, text: "again" }),
    ).rejects.toSatisfy(code("ECHO_EXISTS"));
    const fresh = await echoes.reserveEchoId(b, moment.id);
    await expect(
      echoes.addEcho(b, { id: fresh, momentId: moment.id, text: "  " }),
    ).rejects.toSatisfy(code("INVALID_ECHO"));
    expect(await M.Echo.countDocuments()).toBe(1);
  });
});

describe("sorting mentions (AC-7)", () => {
  it("names the people who fail and drops repeats", async () => {
    const { b, c, d, moment } = await setup();
    const stranger = await person("zz");
    const result = await echoes.classifyMentions(b, moment.id, [
      c,
      c,
      d,
      stranger,
      b,
      "junk",
    ]);
    expect(result.valid.sort()).toEqual([c, d].sort());
    expect(result.invalid.sort()).toEqual([stranger, b, "junk"].sort());
  });

  it("refuses a person who is a friend of the writer but not of the Moment's author", async () => {
    const { b, moment } = await setup();
    const onlyB = await person("ee");
    await befriend(b, onlyB);
    expect(
      (await echoes.classifyMentions(b, moment.id, [onlyB])).invalid,
    ).toEqual([onlyB]);
    await expect(echo(b, moment.id, { mentionIds: [onlyB] })).rejects.toSatisfy(
      code("NOT_A_FRIEND"),
    );
  });

  it("does not refuse a Companion as a mention, so they still get only the mention", async () => {
    const { a, b, moment } = await setup();
    await expect(echo(b, moment.id, { mentionIds: [a] })).rejects.toSatisfy(
      code("NOT_A_FRIEND"),
    );
    const c = await person("ff");
    await befriend(a, c);
    await befriend(b, c);
    const two = await pin(a, { companionIds: [b, c] });
    await expect(echo(b, two.id, { mentionIds: [c] })).resolves.toBeTruthy();
  });
});

describe("the mention picker list (AC-5)", () => {
  it("lists friends of both who are not in the Moment, by name", async () => {
    const { a, b, c, d, moment } = await setup();
    const list = await echoes.listMentionable(b, moment.id);
    expect(list.map((p) => p.id)).toEqual([c, d]);
    expect(list[0]).toMatchObject({ displayName: "CC", username: "cc_" });
    // The author sees their own friends who are not in the Moment.
    expect(
      (await echoes.listMentionable(a, moment.id)).map((p) => p.id),
    ).toEqual([c, d]);
  });

  it("leaves out friends of the writer who are not friends of the author", async () => {
    const { b, moment } = await setup();
    const onlyB = await person("ee");
    await befriend(b, onlyB);
    expect(
      (await echoes.listMentionable(b, moment.id)).map((p) => p.id),
    ).not.toContain(onlyB);
  });

  it("gives a mentioned reader nothing and a stranger NOT_FOUND", async () => {
    const { b, c, moment } = await setup();
    await echo(b, moment.id, { mentionIds: [c] });
    expect(await echoes.listMentionable(c, moment.id)).toEqual([]);
    await expect(
      echoes.listMentionable(await person("zz"), moment.id),
    ).rejects.toSatisfy(code("NOT_FOUND"));
  });
});

describe("removing an Echo (AC-10)", () => {
  it("lets the Echo's author and the Moment's author delete it, and nobody else", async () => {
    const { a, b, moment } = await setup();
    const e = await person("gg");
    await befriend(a, e);
    const three = await pin(a, { companionIds: [b, e] });

    const mine = await echo(b, three.id);
    await expect(echoes.deleteEcho(e, mine.id)).rejects.toSatisfy(
      code("NOT_FOUND"),
    );
    await echoes.deleteEcho(a, mine.id);
    expect(await M.Echo.countDocuments()).toBe(0);

    const again = await echo(b, three.id);
    await echoes.deleteEcho(b, again.id);
    expect(await M.Echo.countDocuments()).toBe(0);
    expect(moment.id).toBeTruthy();
  });

  it("takes away the read access an Echo alone gave, and its notifications", async () => {
    const { a, b, c, moment } = await setup();
    const saved = await echo(b, moment.id, { mentionIds: [c] });
    expect(
      await M.Notification.countDocuments({
        echoId: new Types.ObjectId(saved.id),
      }),
    ).toBeGreaterThan(0);

    await echoes.deleteEcho(a, saved.id);
    await expect(moments.getMoment(c, moment.id)).rejects.toSatisfy(
      code("NOT_FOUND"),
    );
    expect(
      await M.Notification.countDocuments({
        echoId: new Types.ObjectId(saved.id),
      }),
    ).toBe(0);
  });
});
