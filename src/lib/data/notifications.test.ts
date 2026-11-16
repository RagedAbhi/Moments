import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isDataError } from "./errors";

vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async () => undefined,
}));

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let moments: typeof import("./moments");
let echoes: typeof import("./echoes");
let inbox: typeof import("./notifications");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"Moment" | "Keepsake" | "User" | "Friendship" | "Echo" | "Notification", mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  friends = await import("./friends");
  moments = await import("./moments");
  echoes = await import("./echoes");
  inbox = await import("./notifications");
  M = {
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
    User: (await import("@/models/user")).User,
    Friendship: (await import("@/models/friendship")).Friendship,
    Echo: (await import("@/models/echo")).Echo,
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

async function echo(viewer: string, momentId: string, extra: Record<string, unknown> = {}) {
  const id = await echoes.reserveEchoId(viewer, momentId);
  return echoes.addEcho(viewer, { id, momentId, text: "I remember the rain", ...extra });
}

/** Everything in a person's inbox, as `type` strings. */
async function types(viewer: string) {
  return (await inbox.listNotifications(viewer)).notifications.map((n) => n.type);
}

const code = (c: string) => (e: unknown) => isDataError(e, c as never);

describe("friend notifications (AC-12)", () => {
  it("tells the other person about a request, and the requester about an accept", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await friends.requestFriend(a, b);
    expect(await types(b)).toEqual(["friend_request"]);
    expect(await types(a)).toEqual([]);

    const [request] = (await inbox.listNotifications(b)).notifications;
    expect(request.actor).toEqual({ id: a, displayName: "AA" });
    expect(request.friendshipId).toBeTruthy();

    await friends.respondFriend(b, a, true);
    expect(await types(a)).toEqual(["friend_accepted"]);
    expect((await inbox.listNotifications(a)).notifications[0].actor.id).toBe(b);
  });

  it("does not notify for asking twice, a decline, or an unfriend", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await friends.requestFriend(a, b);
    await friends.requestFriend(a, b);
    expect(await M.Notification.countDocuments()).toBe(1);

    await friends.respondFriend(b, a, false);
    await friends.unfriend(a, b).catch(() => undefined);
    expect(await M.Notification.countDocuments()).toBe(1);
  });

  it("sends one friend_accepted to the original requester when requests cross", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await friends.requestFriend(a, b);
    expect(await friends.requestFriend(b, a)).toBe("accepted");
    expect(await types(a)).toEqual(["friend_accepted"]);
    expect(await types(b)).toEqual(["friend_request"]);
  });
});

describe("tagged and Echo notifications (AC-12)", () => {
  async function trio() {
    const a = await person("aa"); // Moment author
    const b = await person("bb"); // Companion
    const c = await person("cc"); // friend of both
    await befriend(a, b);
    await befriend(a, c);
    await befriend(b, c);
    await M.Notification.deleteMany({});
    return { a, b, c };
  }

  it("tells every Companion except the author that they were tagged", async () => {
    const { a, b, c } = await trio();
    const moment = await pin(a, { companionIds: [b, c] });
    expect(await types(b)).toEqual(["tagged_companion"]);
    expect(await types(c)).toEqual(["tagged_companion"]);
    expect(await types(a)).toEqual([]);

    const [n] = (await inbox.listNotifications(b)).notifications;
    expect(n).toMatchObject({ momentId: moment.id, momentTitle: "Beach day", actor: { id: a }, read: false });
  });

  it("gives a Moment with no Companions no notifications", async () => {
    const { a } = await trio();
    await pin(a);
    expect(await M.Notification.countDocuments()).toBe(0);
  });

  it("sends new_echo to Companions, mentioned_echo to the mentioned, and nothing to the author", async () => {
    const { a, b, c } = await trio();
    const moment = await pin(a, { companionIds: [b] });
    await M.Notification.deleteMany({});

    await echo(b, moment.id, { mentionIds: [c] });
    expect(await types(a)).toEqual(["new_echo"]);
    expect(await types(c)).toEqual(["mentioned_echo"]);
    expect(await types(b)).toEqual([]);
  });

  it("gives a person who is both a Companion and mentioned only the mention", async () => {
    const { a, b, c } = await trio();
    const moment = await pin(a, { companionIds: [b, c] });
    await M.Notification.deleteMany({});

    await echo(b, moment.id, { mentionIds: [c, c] });
    expect(await types(c)).toEqual(["mentioned_echo"]);
    expect(await M.Notification.countDocuments({ recipientId: c })).toBe(1);
    expect(await types(a)).toEqual(["new_echo"]);
  });

  it("keeps the Echo when a notification cannot be written", async () => {
    const { a, b } = await trio();
    const moment = await pin(a, { companionIds: [b] });
    const spy = vi.spyOn(M.Notification, "insertMany").mockRejectedValueOnce(new Error("boom"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(echo(b, moment.id)).resolves.toMatchObject({ text: "I remember the rain" });
    expect(await M.Echo.countDocuments()).toBe(1);
    spy.mockRestore();
    quiet.mockRestore();
  });
});

describe("the inbox (AC-12, AC-16)", () => {
  it("names a Moment only while the viewer can still read it", async () => {
    const a = await person("aa");
    const b = await person("bb");
    const stranger = await person("zz");
    await befriend(a, b);
    const mine = await pin(a, { companionIds: [b], title: "Readable" });
    const secret = await pin(a, { title: "Secret" });

    // A notification that points at a Moment b cannot read (for example a left over row).
    await M.Notification.create({ recipientId: b, type: "new_echo", actorId: a, momentId: secret.id });
    const { notifications } = await inbox.listNotifications(b);
    const readable = notifications.find((n) => n.momentTitle === "Readable");
    const hidden = notifications.find((n) => n.type === "new_echo");
    expect(readable?.momentId).toBe(mine.id);
    expect(hidden).toMatchObject({ momentId: undefined, momentTitle: undefined });
    expect(JSON.stringify(notifications)).not.toContain("Secret");
    expect(stranger).toBeTruthy();
  });

  it("names a Moment the viewer can read only through a mention", async () => {
    const a = await person("aa");
    const b = await person("bb");
    const c = await person("cc");
    await befriend(a, b);
    await befriend(a, c);
    await befriend(b, c);
    const moment = await pin(a, { companionIds: [b], title: "Mention me" });
    await echo(b, moment.id, { mentionIds: [c] });

    const [n] = (await inbox.listNotifications(c)).notifications;
    expect(n).toMatchObject({ type: "mentioned_echo", momentId: moment.id, momentTitle: "Mention me" });
  });

  it("gives a readable Moment's first own photo thumbnail, never an Echo's or a hidden Moment's (spec 0016 preview)", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await befriend(a, b);
    const shown = await pin(a, { companionIds: [b], title: "Shown" });
    const secret = await pin(a, { title: "Secret" });
    const photo = (momentId: string, key: string, extra: Record<string, unknown> = {}) =>
      M.Keepsake.create({ momentId, uploaderId: a, key, thumbKey: `${key}-thumb`, width: 10, height: 10, bytes: 1, ...extra });
    await photo(shown.id, "k/first");
    await photo(shown.id, "k/second");
    await photo(secret.id, "k/secret");
    await M.Notification.create({ recipientId: b, type: "new_echo", actorId: a, momentId: secret.id });

    const { notifications } = await inbox.listNotifications(b);
    expect(notifications.find((n) => n.momentTitle === "Shown")?.thumbKey).toBe("k/first-thumb");
    expect(notifications.find((n) => n.type === "new_echo")?.thumbKey).toBeUndefined();
    expect(JSON.stringify(notifications)).not.toContain("k/secret");
  });

  it("leaves thumbKey out for a Moment with no photos, or only an Echo's photo", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await befriend(a, b);
    const moment = await pin(a, { companionIds: [b], title: "Words only" });
    await M.Keepsake.create({
      momentId: moment.id,
      echoId: new mongoose.Types.ObjectId(),
      uploaderId: b,
      key: "k/echo",
      thumbKey: "k/echo-thumb",
      width: 10,
      height: 10,
      bytes: 1,
    });
    const { notifications } = await inbox.listNotifications(b);
    expect(notifications.find((n) => n.momentTitle === "Words only")?.thumbKey).toBeUndefined();
  });

  it("flags a friend request as pending only while it still waits on the viewer", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await friends.requestFriend(a, b);
    expect((await inbox.listNotifications(b)).notifications[0]).toMatchObject({ type: "friend_request", requestPending: true });

    await friends.respondFriend(b, a, true);
    expect((await inbox.listNotifications(b)).notifications[0].requestPending).toBe(false);
    // Rows that are not requests carry no flag.
    expect((await inbox.listNotifications(a)).notifications[0].requestPending).toBeUndefined();
  });

  it("counts unread, marks read, and only touches your own", async () => {
    const a = await person("aa");
    const b = await person("bb");
    const c = await person("cc");
    await friends.requestFriend(a, b);
    await friends.requestFriend(c, b);
    expect(await inbox.countUnread(b)).toBe(2);

    const [first, second] = (await inbox.listNotifications(b)).notifications;
    // Someone else's ids, junk, and a repeat are all ignored.
    expect(await inbox.markRead(a, [first.id])).toBe(0);
    expect(await inbox.markRead(b, [first.id, "nope", first.id])).toBe(1);
    expect(await inbox.markRead(b, [first.id])).toBe(0);
    expect(await inbox.countUnread(b)).toBe(1);

    const after = (await inbox.listNotifications(b)).notifications;
    expect(after.find((n) => n.id === first.id)?.read).toBe(true);
    expect(after.find((n) => n.id === second.id)?.read).toBe(false);
  });

  it("pages newest first, 20 at a time, with a stable cursor", async () => {
    const me = await person("me");
    const other = await person("other");
    for (let i = 0; i < 22; i++) {
      await M.Notification.create({ recipientId: me, type: "friend_request", actorId: other, createdAt: new Date(1_700_000_000_000 + i) });
    }
    const first = await inbox.listNotifications(me);
    expect(first.notifications).toHaveLength(20);
    // A new one arriving does not shift the next page.
    await M.Notification.create({ recipientId: me, type: "friend_request", actorId: other, createdAt: new Date() });
    const second = await inbox.listNotifications(me, first.nextCursor);
    expect(second.notifications).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.notifications, ...second.notifications].map((n) => n.id)).size).toBe(22);
    await expect(inbox.listNotifications(me, "junk")).rejects.toSatisfy(code("INVALID_CURSOR"));
  });

  it("shows only your own notifications", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await friends.requestFriend(a, b);
    expect(await inbox.listNotifications(a)).toEqual({ notifications: [], nextCursor: null });
    expect(await inbox.countUnread(a)).toBe(0);
    await expect(inbox.listNotifications(new Types.ObjectId().toString())).resolves.toBeTruthy();
    await expect(inbox.listNotifications("nope")).rejects.toSatisfy(code("NOT_FOUND"));
  });
});

describe("deleting removes the notifications that point at it (AC-10)", () => {
  it("deleting an Echo removes its notifications and keeps the Moment's", async () => {
    const a = await person("aa");
    const b = await person("bb");
    const c = await person("cc");
    await befriend(a, b);
    await befriend(a, c);
    await befriend(b, c);
    const moment = await pin(a, { companionIds: [b] });
    const made = await echo(b, moment.id, { mentionIds: [c] });
    expect(await M.Notification.countDocuments({ echoId: made.id })).toBe(2);

    await echoes.deleteEcho(b, made.id);
    expect(await M.Notification.countDocuments({ echoId: made.id })).toBe(0);
    expect(await M.Notification.countDocuments({ momentId: moment.id, type: "tagged_companion" })).toBe(1);
    expect(await types(c)).not.toContain("mentioned_echo");
  });

  it("deleting a Moment removes every notification about it and its Echoes", async () => {
    const a = await person("aa");
    const b = await person("bb");
    await befriend(a, b);
    const moment = await pin(a, { companionIds: [b] });
    await echo(b, moment.id);
    const other = await pin(a, { companionIds: [b], title: "Other" });
    expect(await M.Notification.countDocuments({ momentId: moment.id })).toBe(2);

    await moments.deleteMoment(a, moment.id);
    expect(await M.Notification.countDocuments({ momentId: moment.id })).toBe(0);
    expect(await M.Notification.countDocuments({ momentId: other.id })).toBe(1);
  });
});

describe("like notifications (spec 0011 AC-8, AC-9)", () => {
  async function pair() {
    const a = await person("aa"); // author
    const b = await person("bb"); // friend and Companion
    await befriend(a, b);
    const moment = await pin(a, { companionIds: [b] });
    await M.Notification.deleteMany({});
    return { a, b, moment };
  }
  const likes = async () => await import("./likes");

  it("tells the author once, and a repeat, an unlike or a like again adds nothing", async () => {
    const { a, b, moment } = await pair();
    const { setLike } = await likes();
    await setLike(b, moment.id, true);
    expect(await types(a)).toEqual(["liked_moment"]);
    const [n] = (await inbox.listNotifications(a)).notifications;
    expect(n).toMatchObject({ actor: { id: b }, momentId: moment.id, momentTitle: "Beach day", read: false });

    await setLike(b, moment.id, true);
    await setLike(b, moment.id, false);
    await setLike(b, moment.id, true);
    expect(await M.Notification.countDocuments({ type: "liked_moment" })).toBe(1);
  });

  it("does not notify for your own like, a failed like, or an unlike", async () => {
    const { a, b, moment } = await pair();
    const { setLike } = await likes();
    await setLike(a, moment.id, true);
    expect(await M.Notification.countDocuments()).toBe(0);

    const stranger = await person("zz");
    await expect(setLike(stranger, moment.id, true)).rejects.toBeTruthy();
    await setLike(b, moment.id, false);
    expect(await M.Notification.countDocuments()).toBe(0);
  });

  it("keeps one row when two likes arrive at the same moment", async () => {
    const { b, moment } = await pair();
    const { setLike } = await likes();
    await Promise.all([setLike(b, moment.id, true), setLike(b, moment.id, true)]);
    expect(await M.Notification.countDocuments({ type: "liked_moment" })).toBe(1);
  });

  it("removes like notifications with the Moment", async () => {
    const { a, b, moment } = await pair();
    const { setLike } = await likes();
    await setLike(b, moment.id, true);
    await moments.deleteMoment(a, moment.id);
    expect(await M.Notification.countDocuments({ type: "liked_moment" })).toBe(0);
  });
});

describe("mark all read (spec 0011 AC-7, AC-13)", () => {
  it("marks every unread row, including ones beyond one page, and only the viewer's own", async () => {
    const me = await person("me");
    const other = await person("other");
    const actor = await person("actor");
    for (let i = 0; i < 25; i++) {
      await M.Notification.create({ recipientId: me, type: "friend_request", actorId: actor, createdAt: new Date(1_700_000_000_000 + i) });
    }
    await M.Notification.create({ recipientId: other, type: "friend_request", actorId: actor });

    expect(await inbox.markAllRead(me)).toBe(25);
    expect(await inbox.countUnread(me)).toBe(0);
    expect(await inbox.countUnread(other)).toBe(1);
    expect(await inbox.markAllRead(me)).toBe(0);
    await expect(inbox.markAllRead("nope")).rejects.toSatisfy(code("NOT_FOUND"));
  });
});

describe("a dealt with friend request stops counting (spec 0011 AC-15)", () => {
  it("is read after an accept, a decline, a cancel and a crossed request", async () => {
    const a = await person("aa");
    const b = await person("bb");
    const c = await person("cc");
    const d = await person("dd");

    await friends.requestFriend(a, b);
    await friends.respondFriend(b, a, true);
    expect(await inbox.countUnread(b)).toBe(0);

    await friends.requestFriend(c, b);
    expect(await inbox.countUnread(b)).toBe(1);
    await friends.respondFriend(b, c, false);
    expect(await inbox.countUnread(b)).toBe(0);

    // A new request after a decline is the only unread request row for that pair.
    await friends.requestFriend(c, b);
    expect(await inbox.countUnread(b)).toBe(1);
    await friends.unfriend(c, b);
    expect(await inbox.countUnread(b)).toBe(0);

    await friends.requestFriend(d, b);
    expect(await friends.requestFriend(b, d)).toBe("accepted");
    expect(await M.Notification.countDocuments({ recipientId: b, type: "friend_request", readAt: null })).toBe(0);
  });
});

describe("indexes (AC-12, AC-16)", () => {
  it("builds the inbox index, the 90 day TTL and the cascade indexes", async () => {
    const indexes = await M.Notification.listIndexes();
    expect(indexes.some((i) => i.name === "recipientId_1_createdAt_-1__id_-1")).toBe(true);
    expect(indexes.find((i) => i.name === "createdAt_1")?.expireAfterSeconds).toBe(90 * 24 * 60 * 60);
    expect(indexes.some((i) => i.name === "momentId_1")).toBe(true);
    expect(indexes.some((i) => i.name === "echoId_1")).toBe(true);
    const unique = indexes.find((i) => i.name === "recipientId_1_actorId_1_momentId_1");
    expect(unique?.unique).toBe(true);
    expect(unique?.partialFilterExpression).toEqual({ type: "liked_moment" });
  });
});
