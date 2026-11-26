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

const bucket = new Map<string, number>();
const deleted: string[] = [];
vi.mock("@/lib/storage", () => ({
  objectSize: async (key: string) => bucket.get(key) ?? null,
  deleteObjects: async (keys: string[]) => {
    deleted.push(...keys);
  },
}));

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let moments: typeof import("./moments");
let echoes: typeof import("./echoes");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<
  "Moment" | "Keepsake" | "User" | "Friendship" | "Echo",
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
  };
  await (await import("@/lib/db")).connectDb();
  await Promise.all(Object.values(M).map((m) => m.syncIndexes()));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  bucket.clear();
  deleted.length = 0;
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

function momentPhoto(momentId: string) {
  const key = `moments/${momentId}/${crypto.randomUUID()}.jpg`;
  bucket.set(key, 1000);
  bucket.set(key.replace(/\.jpg$/, "-thumb.jpg"), 50);
  return {
    key,
    thumbKey: key.replace(/\.jpg$/, "-thumb.jpg"),
    width: 800,
    height: 600,
    bytes: 1000,
  };
}

function echoPhoto(momentId: string, echoId: string) {
  const key = `moments/${momentId}/echoes/${echoId}/${crypto.randomUUID()}.jpg`;
  bucket.set(key, 1000);
  bucket.set(key.replace(/\.jpg$/, "-thumb.jpg"), 50);
  return {
    key,
    thumbKey: key.replace(/\.jpg$/, "-thumb.jpg"),
    width: 800,
    height: 600,
    bytes: 1000,
  };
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

describe("friendships (AC-5)", () => {
  it("becomes a friendship only when the other person accepts", async () => {
    const a = await person("aa");
    const b = await person("bb");
    expect(await friends.requestFriend(a, b)).toBe("pending");
    expect(await friends.listFriends(a)).toEqual([]);
    expect((await friends.listRequests(b)).incoming).toEqual([
      { id: a, displayName: "AA", username: "aa_", taggedCount: 0 },
    ]);
    expect((await friends.listRequests(a)).outgoing).toEqual([
      { id: b, displayName: "BB", username: "bb_" },
    ]);

    // The sender cannot accept their own request.
    await expect(friends.respondFriend(a, a, true)).rejects.toSatisfy(
      code("NO_SUCH_REQUEST"),
    );
    await expect(friends.respondFriend(a, b, true)).rejects.toSatisfy(
      code("NO_SUCH_REQUEST"),
    );

    await friends.respondFriend(b, a, true);
    expect(await friends.listFriends(a)).toEqual([
      { id: b, displayName: "BB", username: "bb_" },
    ]);
    expect(await friends.listFriends(b)).toEqual([
      { id: a, displayName: "AA", username: "aa_" },
    ]);
    await expect(friends.requestFriend(a, b)).rejects.toSatisfy(
      code("ALREADY_FRIENDS"),
    );
  });

  it("keeps one row when both ask at once, and ends accepted", async () => {
    const a = await person("aa");
    const b = await person("bb");
    const results = await Promise.allSettled([
      friends.requestFriend(a, b),
      friends.requestFriend(b, a),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    expect(await M.Friendship.countDocuments()).toBe(1);

    // Whatever the interleaving, a second request from either side settles it as accepted.
    await friends.requestFriend(a, b).catch(() => undefined);
    await friends.requestFriend(b, a).catch(() => undefined);
    expect((await M.Friendship.findOne().lean())?.status).toBe("accepted");
  });

  it("treats a request to someone who already asked you as an accept", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await friends.requestFriend(a, b);
    expect(await friends.requestFriend(b, a)).toBe("accepted");
    expect(await M.Friendship.countDocuments()).toBe(1);
  });

  it("stores the pair sorted, so swapping the order cannot make a second row", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await friends.requestFriend(b, a);
    await friends.requestFriend(a, b);
    const rows = await M.Friendship.find().lean();
    expect(rows).toHaveLength(1);
    expect(rows[0].userIds.map(String)).toEqual([a, b].sort());
    expect(rows[0].pairKey).toBe([a, b].sort().join(":"));
  });

  it("declining, cancelling and unfriending delete the row and leave Moments alone", async () => {
    const a = await person("aa");
    const b = await person("bb");
    const c = await person("cc");

    await friends.requestFriend(a, b);
    await friends.respondFriend(b, a, false);
    expect(await M.Friendship.countDocuments()).toBe(0);

    await friends.requestFriend(a, b);
    await friends.unfriend(a, b); // cancel
    expect(await M.Friendship.countDocuments()).toBe(0);

    await friends.requestFriend(a, b);
    await expect(friends.unfriend(b, a)).rejects.toSatisfy(code("NOT_FOUND")); // decline is respondFriend
    await friends.respondFriend(b, a, true);

    const shared = await pin(a, { companionIds: [b] });
    await friends.unfriend(b, a);
    expect(await friends.listFriends(a)).toEqual([]);
    // A former friend who was tagged keeps the Moment (no Moment is rewritten).
    expect((await moments.getMoment(b, shared.id)).title).toBe("Beach day");
    await expect(friends.unfriend(a, c)).rejects.toSatisfy(code("NOT_FOUND"));
  });

  it("refuses yourself and people who do not exist, and finds people by exact username only", async () => {
    const a = await person("aa");
    await expect(friends.requestFriend(a, a)).rejects.toSatisfy(
      code("NOT_FOUND"),
    );
    await expect(
      friends.requestFriend(a, new Types.ObjectId().toString()),
    ).rejects.toSatisfy(code("NOT_FOUND"));
    const b = await person("bobby");
    expect(await friends.findUserByUsername(a, " Bobby ")).toEqual({
      id: b,
      displayName: "BOBBY",
    });
    await expect(friends.findUserByUsername(a, "bob")).rejects.toSatisfy(
      code("NOT_FOUND"),
    );
  });
});

describe("Companions (AC-4)", () => {
  it("tags accepted friends, always includes the author, and drops duplicates", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await befriend(a, b);
    const moment = await pin(a, { companionIds: [b, b, a] });
    expect(moment.companions.map((c) => c.id)).toEqual([a, b]);
    expect((await moments.listHearth(b)).moments.map((m) => m.id)).toEqual([
      moment.id,
    ]);
  });

  it("refuses a non friend, a request they sent you, and writes nothing (a request you sent is a pending tag, spec 0006)", async () => {
    const a = await person("aa");
    const stranger = await person("zz");
    const asked = await person("pp");
    await friends.requestFriend(asked, a);
    for (const bad of [
      [stranger],
      [asked],
      ["nope"],
      [new Types.ObjectId().toString()],
    ]) {
      await expect(pin(a, { companionIds: bad })).rejects.toSatisfy(
        code("NOT_A_FRIEND"),
      );
    }
    expect(await M.Moment.countDocuments()).toBe(0);
  });

  it("caps Companions at 30 including the author", async () => {
    const a = await person("aa");
    const ids: string[] = [];
    for (let i = 0; i < 30; i++) {
      const p = await person(`p${i}`);
      await befriend(a, p);
      ids.push(p);
    }
    await expect(pin(a, { companionIds: ids })).rejects.toSatisfy(
      code("INVALID_MOMENT"),
    );
    expect(
      (await pin(a, { companionIds: ids.slice(0, 29) })).companions,
    ).toHaveLength(30);
  });

  it("makes Lifeline for a friend show only the Moments you share", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await befriend(a, b);
    await pin(a, { title: "Just me" });
    await pin(a, { title: "Together", eventDate: "2001", companionIds: [b] });
    await pin(b, { title: "Theirs" });
    const lifeline = await moments.listLifeline(a, b);
    expect(lifeline.flatMap((g) => g.moments.map((m) => m.title))).toEqual([
      "Together",
    ]);
    expect(lifeline[0].year).toBe("2001");
  });
});

describe("Echoes (AC-6, AC-17)", () => {
  async function trio() {
    const a = await person("aa"); // Moment author
    const b = await person("bb"); // Companion, writes the Echo
    const c = await person("cc"); // friend of both, gets mentioned
    await befriend(a, b);
    await befriend(a, c);
    await befriend(b, c);
    const moment = await pin(a, { companionIds: [b] });
    return { a, b, c, moment };
  }

  it("lets a Companion add an Echo with text, photos and mentions", async () => {
    const { b, c, moment } = await trio();
    const id = await echoes.reserveEchoId(b, moment.id);
    const photo = echoPhoto(moment.id, id);
    const added = await echoes.addEcho(b, {
      id,
      momentId: moment.id,
      text: "  Rain!  ",
      mentionIds: [c, c],
      keepsakes: [photo],
    });
    expect(added).toMatchObject({
      text: "Rain!",
      author: { id: b },
      mentions: [{ id: c }],
    });
    expect(added.keepsakes.map((k) => k.key)).toEqual([photo.key]);
  });

  it("refuses empty text and a missing upload", async () => {
    const { b, moment } = await trio();
    const id = await echoes.reserveEchoId(b, moment.id);
    await expect(
      echoes.addEcho(b, { id, momentId: moment.id, text: "  " }),
    ).rejects.toSatisfy(code("INVALID_ECHO"));
    const photo = echoPhoto(moment.id, id);
    bucket.delete(photo.key);
    await expect(
      echoes.addEcho(b, {
        id,
        momentId: moment.id,
        text: "x",
        keepsakes: [photo],
      }),
    ).rejects.toSatisfy(code("MISSING_OBJECT"));
    expect(await M.Echo.countDocuments()).toBe(0);
  });

  it("refuses an Echo photo whose key sits under another Echo or a Moment path", async () => {
    const { b, moment } = await trio();
    const id = await echoes.reserveEchoId(b, moment.id);
    for (const photo of [
      echoPhoto(moment.id, new Types.ObjectId().toString()),
      momentPhoto(moment.id),
      echoPhoto(new Types.ObjectId().toString(), id),
    ]) {
      await expect(
        echoes.addEcho(b, {
          id,
          momentId: moment.id,
          text: "x",
          keepsakes: [photo],
        }),
      ).rejects.toSatisfy(code("INVALID_KEEPSAKE"));
    }
    const six = Array.from({ length: 6 }, () => echoPhoto(moment.id, id));
    await expect(
      echoes.addEcho(b, { id, momentId: moment.id, text: "x", keepsakes: six }),
    ).rejects.toSatisfy(code("INVALID_KEEPSAKE"));
    expect(await M.Keepsake.countDocuments()).toBe(0);
  });

  it("refuses everyone who is not a Companion", async () => {
    const { c, moment } = await trio();
    const stranger = await person("zz");
    // c is not yet a Companion and not mentioned: cannot even see it.
    await expect(echoes.reserveEchoId(c, moment.id)).rejects.toSatisfy(
      code("NOT_FOUND"),
    );
    await expect(echoes.reserveEchoId(stranger, moment.id)).rejects.toSatisfy(
      code("NOT_FOUND"),
    );
  });

  it("refuses a mentioned person who tries to add an Echo", async () => {
    const { b, c, moment } = await trio();
    await echo(b, moment.id, { mentionIds: [c] });
    await expect(echoes.reserveEchoId(c, moment.id)).rejects.toSatisfy(
      code("NOT_COMPANION"),
    );
    await expect(
      echoes.addEcho(c, {
        id: new Types.ObjectId().toString(),
        momentId: moment.id,
        text: "me too",
      }),
    ).rejects.toSatisfy(code("NOT_COMPANION"));
  });

  it("refuses mentions of non friends, of someone who is a friend of only one author, and of yourself", async () => {
    const { a, b, moment } = await trio();
    const stranger = await person("zz");
    const onlyB = await person("only_b");
    await befriend(b, onlyB);
    const onlyA = await person("only_a");
    await befriend(a, onlyA);

    for (const mentionIds of [[stranger], [onlyB], [onlyA]]) {
      await expect(echo(b, moment.id, { mentionIds })).rejects.toSatisfy(
        code("NOT_A_FRIEND"),
      );
    }
    await expect(echo(b, moment.id, { mentionIds: [b] })).rejects.toSatisfy(
      code("INVALID_MENTION"),
    );
    await expect(
      echo(b, moment.id, { mentionIds: ["nope"] }),
    ).rejects.toSatisfy(code("INVALID_MENTION"));
    expect(await M.Echo.countDocuments()).toBe(0);
  });

  it("allows at most 10 mentions", async () => {
    const a = await person("aa");
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      const p = await person(`p${i}`);
      await befriend(a, p);
      ids.push(p);
    }
    const moment = await pin(a);
    await expect(echo(a, moment.id, { mentionIds: ids })).rejects.toSatisfy(
      code("INVALID_MENTION"),
    );
    expect(
      (await echo(a, moment.id, { mentionIds: ids.slice(0, 10) })).mentions,
    ).toHaveLength(10);
  });

  it("removes the Echo if the Moment was deleted while it was being written", async () => {
    const { a, b, moment } = await trio();
    const id = await echoes.reserveEchoId(b, moment.id);
    const photo = echoPhoto(moment.id, id);
    await moments.deleteMoment(a, moment.id);
    await expect(
      echoes.addEcho(b, {
        id,
        momentId: moment.id,
        text: "late",
        keepsakes: [photo],
      }),
    ).rejects.toSatisfy(code("NOT_FOUND"));
    expect(await M.Echo.countDocuments()).toBe(0);
    expect(await M.Keepsake.countDocuments()).toBe(0);
  });
});

describe("reading by mention (AC-7)", () => {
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

  it("lets a mentioned person read the Moment and its Echoes, but keeps it off their Hearth", async () => {
    const { b, c, moment } = await setup();
    await expect(moments.getMoment(c, moment.id)).rejects.toSatisfy(
      code("NOT_FOUND"),
    );
    await echo(b, moment.id, { mentionIds: [c] });

    const seen = await moments.getMoment(c, moment.id);
    expect(seen.title).toBe("Beach day");
    expect(seen.echoes).toHaveLength(1);
    expect((await moments.listHearth(c)).moments).toEqual([]);

    const list = await echoes.listMentionedIn(c);
    expect(list.moments.map((m) => m.id)).toEqual([moment.id]);
  });

  it("gives strangers and former friends who were never Companions the same NOT_FOUND", async () => {
    const { a, moment } = await setup();
    const stranger = await person("zz");
    const former = await person("former");
    await befriend(a, former);
    await friends.unfriend(a, former);
    for (const who of [stranger, former]) {
      await expect(moments.getMoment(who, moment.id)).rejects.toSatisfy(
        code("NOT_FOUND"),
      );
    }
    await expect(
      moments.getMoment(stranger, new Types.ObjectId().toString()),
    ).rejects.toSatisfy(code("NOT_FOUND"));
  });

  it("keeps access after unfriending, because the mention was already written", async () => {
    const { b, c, moment } = await setup();
    await echo(b, moment.id, { mentionIds: [c] });
    await friends.unfriend(b, c);
    expect((await moments.getMoment(c, moment.id)).echoes).toHaveLength(1);
  });

  it("pages the Mentioned in list newest first with a cursor", async () => {
    const a = await person("aa");
    const c = await person("cc");
    await befriend(a, c);
    const ids: string[] = [];
    for (let i = 0; i < 22; i++) {
      const m = await pin(a, { title: `M${i}` });
      // The rate limit (spec 0009 AC-13) is not what this test is about, so clear it each time.
      await mongoose.connection.collection("loginattempts").deleteMany({});
      await echo(a, m.id, { mentionIds: [c] });
      ids.push(m.id);
    }
    const first = await echoes.listMentionedIn(c);
    expect(first.moments).toHaveLength(20);
    const second = await echoes.listMentionedIn(c, first.nextCursor);
    expect(second.moments).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    expect(
      new Set([...first.moments, ...second.moments].map((m) => m.id)).size,
    ).toBe(22);
  });
});

describe("deleting (AC-10)", () => {
  it("deleting the only Echo that mentions someone removes their access", async () => {
    const a = await person("aa");
    const c = await person("cc");
    await befriend(a, c);
    const moment = await pin(a);
    const first = await echo(a, moment.id, { mentionIds: [c] });
    const second = await echo(a, moment.id, { mentionIds: [c] });

    await echoes.deleteEcho(a, first.id);
    expect((await moments.getMoment(c, moment.id)).echoes).toHaveLength(1); // second still mentions c

    await echoes.deleteEcho(a, second.id);
    await expect(moments.getMoment(c, moment.id)).rejects.toSatisfy(
      code("NOT_FOUND"),
    );
    expect((await echoes.listMentionedIn(c)).moments).toEqual([]);
  });

  it("lets the Echo author delete it, which hides its photos and keeps the files (spec 0021), but not another Companion", async () => {
    const a = await person("aa");
    const b = await person("bb");
    const other = await person("oo");
    await befriend(a, b);
    await befriend(a, other);
    const moment = await pin(a, {
      companionIds: [b, other],
      keepsakes: undefined,
    });
    const id = await echoes.reserveEchoId(b, moment.id);
    const photo = echoPhoto(moment.id, id);
    await echoes.addEcho(b, {
      id,
      momentId: moment.id,
      text: "hi",
      keepsakes: [photo],
    });

    await expect(echoes.deleteEcho(other, id)).rejects.toSatisfy(
      code("NOT_FOUND"),
    ); // a Companion, not the author of either
    expect(await M.Echo.countDocuments()).toBe(1);

    await echoes.deleteEcho(b, id);
    expect(await M.Echo.countDocuments()).toBe(0);
    expect(await M.Keepsake.countDocuments()).toBe(0);
    expect(deleted).toEqual([]);
  });

  it("deleting a Moment hides its Echoes and their photos too, and keeps the files (spec 0021)", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await befriend(a, b);
    const id = moments.reserveMomentId();
    const own = momentPhoto(id);
    const moment = await moments.pinMoment(a, {
      id,
      title: "T",
      eventDate: "2020",
      companionIds: [b],
      keepsakes: [own],
    });
    const echoId = await echoes.reserveEchoId(b, moment.id);
    const theirs = echoPhoto(moment.id, echoId);
    await echoes.addEcho(b, {
      id: echoId,
      momentId: moment.id,
      text: "hi",
      keepsakes: [theirs],
    });

    await expect(moments.deleteMoment(b, moment.id)).rejects.toSatisfy(
      code("NOT_FOUND"),
    ); // Companion, not author
    await moments.deleteMoment(a, moment.id);
    expect(await M.Echo.countDocuments()).toBe(0);
    expect(await M.Keepsake.countDocuments()).toBe(0);
    expect(deleted).toEqual([]);
    expect(own.key).not.toBe(theirs.key);
  });
});
