import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Pending tags (spec 0006 AC-10, AC-11, AC-12, AC-20) on an in memory MongoDB.

vi.mock("@/lib/storage", () => ({ objectSize: async () => 1000, deleteObjects: async () => undefined }));

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let moments: typeof import("./moments");
let tags: typeof import("./tags");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "Moment" | "Friendship" | "Notification", mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  friends = await import("./friends");
  moments = await import("./moments");
  tags = await import("./tags");
  M = {
    User: (await import("@/models/user")).User,
    Moment: (await import("@/models/moment")).Moment,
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

async function person(username: string) {
  const user = await M.User.create({ username, displayName: username.toUpperCase(), passwordHash: "x" });
  return user._id.toString() as string;
}
const share = (author: string, companionIds: string[]) =>
  moments.pinMoment(author, { id: moments.reserveMomentId(), title: "Beach day", eventDate: "2019-07-14", companionIds });
const tagged = (recipient: string) => M.Notification.countDocuments({ recipientId: recipient, type: "tagged_companion" });

describe("classifyTaggable (AC-10)", () => {
  it("sorts friends, pending requests and everyone else", async () => {
    const [a, friend, sent, received, stranger] = await Promise.all(["aaa", "frr", "sen", "rec", "str"].map((n) => person(`${n}name`)));
    await friends.requestFriend(a, friend);
    await friends.respondFriend(friend, a, true);
    await friends.requestFriend(a, sent);
    await friends.requestFriend(received, a);
    const result = await tags.classifyTaggable(a, [friend, sent, received, stranger, a, friend, "nonsense"]);
    expect(result.friends).toEqual([friend]);
    expect(result.pending).toEqual([sent]);
    expect(result.invalid.sort()).toEqual([received, stranger, "nonsense"].sort());
  });
});

describe("pending tags", () => {
  it("counts the author, Companions and pending together against the cap of 30 (AC-7)", async () => {
    const a = await person("author");
    const ids: string[] = [];
    for (let i = 0; i < 30; i++) {
      const p = await person(`pal${String(i).padStart(2, "0")}`);
      await friends.requestFriend(a, p);
      ids.push(p);
    }
    await expect(share(a, ids)).rejects.toMatchObject({ code: "INVALID_MOMENT" });
    const ok = await share(a, ids.slice(0, 29));
    expect(ok.companions).toHaveLength(1);
    expect((await M.Moment.findById(ok.id).lean()).pendingCompanionIds).toHaveLength(29);
  });

  it("resolves on accept, once, even when run twice (AC-11)", async () => {
    const a = await person("author");
    const b = await person("pal");
    await friends.requestFriend(a, b);
    const m = await share(a, [b]);
    await friends.respondFriend(b, a, true);
    await tags.resolvePendingTags(a, b);
    await tags.resolvePendingTags(a, b);
    expect((await moments.getMoment(b, m.id)).companions).toHaveLength(2);
    expect(await tagged(b)).toBe(1);
  });

  it("two resolves at once notify once", async () => {
    const a = await person("author");
    const b = await person("pal");
    await friends.requestFriend(a, b);
    await share(a, [b]);
    await M.Friendship.updateOne({}, { $set: { status: "accepted" } });
    await Promise.all([tags.resolvePendingTags(a, b), tags.resolvePendingTags(a, b)]);
    expect(await tagged(b)).toBe(1);
  });

  it("resolves a crossing request, where the tagged person asks you back (AC-11)", async () => {
    const a = await person("author");
    const b = await person("pal");
    await friends.requestFriend(a, b);
    const m = await share(a, [b]);
    expect(await friends.requestFriend(b, a)).toBe("accepted");
    expect((await moments.getMoment(b, m.id)).id).toBe(m.id);
    expect(await tagged(b)).toBe(1);
  });

  it("drops the tag on decline, cancel and unfriend, and starts from nothing if asked again", async () => {
    const a = await person("author");
    const b = await person("pal");
    const c = await person("third");
    for (const p of [b, c]) await friends.requestFriend(a, p);
    const m = await share(a, [b, c]);
    await friends.respondFriend(b, a, false);
    await friends.unfriend(a, c);
    expect((await M.Moment.findById(m.id).lean()).pendingCompanionIds).toEqual([]);
    await friends.requestFriend(a, b);
    await friends.respondFriend(b, a, true);
    await expect(moments.getMoment(b, m.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("leaves a still pending request alone, and the repair functions settle leftovers", async () => {
    const a = await person("author");
    const b = await person("pal");
    const c = await person("third");
    await friends.requestFriend(a, b);
    await friends.requestFriend(a, c);
    const m = await share(a, [b, c]);
    await tags.resolvePendingTags(a, b);
    expect((await M.Moment.findById(m.id).lean()).pendingCompanionIds).toHaveLength(2);

    // The friendship changed but the pending move did not run (simulated by writing the rows).
    await M.Friendship.updateOne({ userIds: { $all: [a, b] } }, { $set: { status: "accepted" } });
    await M.Friendship.deleteOne({ userIds: { $all: [a, c] } });
    await tags.repairPendingTags(a);
    const stored = await M.Moment.findById(m.id).lean();
    expect(stored.pendingCompanionIds).toEqual([]);
    expect(stored.companionIds.map(String).sort()).toEqual([a, b].sort());
    await tags.repairPendingTagsFor(c);
  });

  it("shows pendingPeople to the author only and never in lists (AC-20)", async () => {
    const a = await person("author");
    const b = await person("pal");
    const c = await person("third");
    await friends.requestFriend(a, b);
    await friends.requestFriend(a, c);
    await friends.respondFriend(c, a, true);
    const m = await share(a, [b, c]);
    expect((await moments.getMoment(a, m.id)).pendingPeople.map((p) => p.id)).toEqual([b]);
    expect((await moments.getMoment(c, m.id)).pendingPeople).toEqual([]);
    expect(JSON.stringify(await moments.listHearth(a))).not.toContain("pending");
    expect(JSON.stringify(await moments.listLifeline(a, a))).not.toContain("pending");
    await expect(moments.getMoment(b, m.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("listRequests taggedCount (AC-12)", () => {
  it("counts Moments the sender tagged you in, with no content", async () => {
    const a = await person("author");
    const b = await person("pal");
    const c = await person("other");
    await friends.requestFriend(a, b);
    await friends.requestFriend(c, b);
    await share(a, [b]);
    await share(a, [b]);
    const { incoming } = await friends.listRequests(b);
    expect(incoming.find((r) => r.id === a)?.taggedCount).toBe(2);
    expect(incoming.find((r) => r.id === c)?.taggedCount).toBe(0);
    expect(Object.keys(incoming[0]).sort()).toEqual(["displayName", "id", "taggedCount", "username"]);
  });
});
