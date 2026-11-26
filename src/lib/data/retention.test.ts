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

// Spec 0021: Moment and Echo deletes copy into the archive first and keep the photo files.

const deletedFiles: string[] = [];
vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async (keys: string[]) => {
    deletedFiles.push(...keys);
  },
}));

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let moments: typeof import("./moments");
let echoes: typeof import("./echoes");
let retention: typeof import("./retention");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<
  | "Moment"
  | "Keepsake"
  | "User"
  | "Friendship"
  | "Echo"
  | "Notification"
  | "DeletedItem",
  mongoose.Model<any>
>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  friends = await import("./friends");
  moments = await import("./moments");
  echoes = await import("./echoes");
  retention = await import("./retention");
  M = {
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
    User: (await import("@/models/user")).User,
    Friendship: (await import("@/models/friendship")).Friendship,
    Echo: (await import("@/models/echo")).Echo,
    Notification: (await import("@/models/notification")).Notification,
    DeletedItem: (await import("@/models/deleted-item")).DeletedItem,
  };
  await (await import("@/lib/db")).connectDb();
  await Promise.all(Object.values(M).map((m) => m.syncIndexes()));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  deletedFiles.length = 0;
  delete process.env.RETENTION_DAYS;
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
});

async function person(username: string) {
  const user = await M.User.create({
    username,
    displayName: username.toUpperCase(),
    passwordHash: "x",
  });
  return user._id.toString() as string;
}

async function befriend(a: string, b: string) {
  await friends.requestFriend(a, b);
  await friends.respondFriend(b, a, true);
}

function photo(prefix: string) {
  const key = `${prefix}/${crypto.randomUUID()}.jpg`;
  return {
    key,
    thumbKey: key.replace(/\.jpg$/, "-thumb.jpg"),
    width: 800,
    height: 600,
    bytes: 1000,
  };
}

async function setup() {
  const a = await person("abhi");
  const b = await person("bela");
  await befriend(a, b);
  const id = moments.reserveMomentId();
  await moments.pinMoment(a, {
    id,
    title: "Trip",
    eventDate: "2020",
    companionIds: [b],
    keepsakes: [
      photo(`moments/${id}`),
      photo(`moments/${id}`),
      photo(`moments/${id}`),
    ],
  });
  return { a, b, id };
}

async function addEcho(viewer: string, momentId: string) {
  return echoes.addEcho(viewer, {
    id: await echoes.reserveEchoId(viewer, momentId),
    momentId,
    text: "Lovely",
  });
}

const archive = () => M.DeletedItem.find().lean();

describe("deleteMoment archives first (AC-1, AC-4, AC-14, AC-18)", () => {
  it("keeps the Moment, its Echoes and every Keepsake row, and removes the live rows but no file", async () => {
    const { a, b, id } = await setup();
    await addEcho(b, id);
    await addEcho(a, id);
    const before = await M.Keepsake.find({ momentId: id }).lean();

    await moments.deleteMoment(a, id);

    const rows = await archive();
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row.kind).toBe("moment");
    expect(row.reason).toBe("author_delete");
    expect(String(row.deletedBy.id)).toBe(a);
    expect(row.snapshot.echoes).toHaveLength(2);
    expect(
      row.snapshot.keepsakes.map((k: { key: string }) => k.key).sort(),
    ).toEqual(before.map((k) => k.key).sort());
    expect(row.active).toBe(true);
    expect(row.subjectIds.map(String).sort()).toEqual([a, b].sort());

    expect(await M.Moment.countDocuments()).toBe(0);
    expect(await M.Echo.countDocuments()).toBe(0);
    expect(await M.Keepsake.countDocuments()).toBe(0);
    expect(deletedFiles).toEqual([]);
  });

  it("stores purgeAfter as deletedAt plus 180 days, copied onto the row", async () => {
    const { a, id } = await setup();
    await moments.deleteMoment(a, id);
    const [row] = await archive();
    expect(row.purgeAfter.getTime() - row.deletedAt.getTime()).toBe(
      180 * 24 * 60 * 60 * 1000,
    );

    process.env.RETENTION_DAYS = "30";
    const second = moments.reserveMomentId();
    await moments.pinMoment(a, { id: second, title: "Two", eventDate: "2021" });
    await moments.deleteMoment(a, second);
    const rows = await archive();
    const old = rows.find((r) => String(r.sourceId) === id)!;
    expect(old.purgeAfter.getTime() - old.deletedAt.getTime()).toBe(
      180 * 24 * 60 * 60 * 1000,
    );
    const fresh = rows.find((r) => String(r.sourceId) === second)!;
    expect(fresh.purgeAfter.getTime() - fresh.deletedAt.getTime()).toBe(
      30 * 24 * 60 * 60 * 1000,
    );
  });

  it("erases notifications about the Moment and does not archive them (AC-5)", async () => {
    const { a, id } = await setup();
    expect(
      await M.Notification.countDocuments({ momentId: new Types.ObjectId(id) }),
    ).toBeGreaterThan(0);
    await moments.deleteMoment(a, id);
    expect(
      await M.Notification.countDocuments({ momentId: new Types.ObjectId(id) }),
    ).toBe(0);
    const [row] = await archive();
    expect(JSON.stringify(row.snapshot)).not.toContain("tagged_companion");
  });

  it("lets nobody else delete it", async () => {
    const { b, id } = await setup();
    await expect(moments.deleteMoment(b, id)).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
    expect(await M.DeletedItem.countDocuments()).toBe(0);
    expect(await M.Moment.countDocuments()).toBe(1);
  });
});

describe("a failed delete can be finished (AC-3)", () => {
  it("finishes from the archive row after the live removal throws, with one archive row", async () => {
    const { a, id } = await setup();
    const spy = vi
      .spyOn(M.Echo, "deleteMany")
      .mockRejectedValueOnce(new Error("boom"));
    await addEcho(a, id);
    await expect(moments.deleteMoment(a, id)).rejects.toThrow("boom");
    spy.mockRestore();

    // The archive row exists and the Moment row is already gone, so adding an Echo is refused.
    expect(await M.DeletedItem.countDocuments()).toBe(1);
    expect(await M.Moment.countDocuments()).toBe(0);
    expect(await M.Echo.countDocuments()).toBe(1);

    await moments.deleteMoment(a, id);
    expect(await M.DeletedItem.countDocuments()).toBe(1);
    expect(await M.Echo.countDocuments()).toBe(0);
    expect(await M.Keepsake.countDocuments()).toBe(0);
  });

  it("adds an Echo that arrived after the archive row was written to the snapshot", async () => {
    const { a, b, id } = await setup();
    const mid = new Types.ObjectId(id);
    // Archive first (Moment row still live), then an Echo lands before the removal finishes.
    const spy = vi
      .spyOn(M.Moment, "deleteOne")
      .mockRejectedValueOnce(new Error("stop"));
    await expect(moments.deleteMoment(a, id)).rejects.toThrow("stop");
    spy.mockRestore();
    await M.Echo.create({
      momentId: mid,
      authorId: new Types.ObjectId(b),
      text: "late",
      mentionIds: [],
    });

    await moments.deleteMoment(a, id);
    const [row] = await archive();
    expect(row.snapshot.echoes.map((e: { text: string }) => e.text)).toEqual([
      "late",
    ]);
    expect(await M.Echo.countDocuments()).toBe(0);
  });

  it("refuses a second live archive row for the same item", async () => {
    const { a, id } = await setup();
    await moments.deleteMoment(a, id);
    await expect(
      M.DeletedItem.create({
        kind: "moment",
        sourceId: new Types.ObjectId(id),
        ownerId: new Types.ObjectId(a),
        snapshot: {},
        deletedAt: new Date(),
        deletedBy: { kind: "user", id: new Types.ObjectId(a) },
        reason: "author_delete",
        purgeAfter: new Date(),
        active: true,
      }),
    ).rejects.toMatchObject({ code: 11000 });
  });
});

describe("deleteEcho archives first (AC-2)", () => {
  it("records author_delete when the author removes their own Echo", async () => {
    const { a, b, id } = await setup();
    const saved = await addEcho(b, id);
    await echoes.deleteEcho(b, saved.id);
    const [row] = await archive();
    expect(row.kind).toBe("echo");
    expect(row.reason).toBe("author_delete");
    expect(String(row.momentId)).toBe(id);
    expect(String(row.ownerId)).toBe(b);
    expect(await M.Echo.countDocuments()).toBe(0);
    expect(deletedFiles).toEqual([]);
    expect(a).toBeTruthy();
  });

  it("records moment_author_removed_echo when the Moment's author removes it", async () => {
    const { a, b, id } = await setup();
    const saved = await addEcho(b, id);
    await echoes.deleteEcho(a, saved.id);
    const [row] = await archive();
    expect(row.reason).toBe("moment_author_removed_echo");
    expect(String(row.deletedBy.id)).toBe(a);
    expect(String(row.ownerId)).toBe(b);
  });

  it("finishes after a failure and keeps one row, and refuses a stranger", async () => {
    const { a, b, id } = await setup();
    const saved = await addEcho(b, id);
    const spy = vi
      .spyOn(M.Notification, "deleteMany")
      .mockRejectedValueOnce(new Error("boom"));
    await expect(echoes.deleteEcho(b, saved.id)).rejects.toThrow("boom");
    spy.mockRestore();
    await echoes.deleteEcho(b, saved.id);
    expect(await M.DeletedItem.countDocuments()).toBe(1);
    await expect(echoes.deleteEcho(a, saved.id)).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
  });
});

describe("retention helpers", () => {
  it("reads RETENTION_DAYS and falls back to 180 for bad values", async () => {
    const rules = await import("./rules");
    expect(rules.retentionDays()).toBe(180);
    process.env.RETENTION_DAYS = "abc";
    expect(rules.retentionDays()).toBe(180);
    process.env.RETENTION_DAYS = "7";
    expect(rules.retentionDays()).toBe(7);
    expect(rules.accountUndoDays()).toBe(14);
    expect(retention.archiveMoment).toBeTypeOf("function");
  });
});

const admin = () => ({ kind: "admin" as const, id: new Types.ObjectId() });

describe("listDeleted and getDeleted (AC-12, AC-18)", () => {
  it("lists newest first, filters by kind, owner, date, restored and subject, and reads one in full", async () => {
    const { a, b, id } = await setup();
    const saved = await addEcho(b, id);
    await echoes.deleteEcho(b, saved.id);
    await moments.deleteMoment(a, id);

    const all = await retention.listDeleted(admin());
    expect(all.items.map((i) => i.kind)).toEqual(["moment", "echo"]);
    expect(
      (await retention.listDeleted(admin(), { kind: "echo" })).items,
    ).toHaveLength(1);
    expect(
      (await retention.listDeleted(admin(), { ownerId: b })).items.map(
        (i) => i.kind,
      ),
    ).toEqual(["echo"]);
    expect(
      (await retention.listDeleted(admin(), { subjectId: b })).items,
    ).toHaveLength(2);
    expect(
      (await retention.listDeleted(admin(), { restored: true })).items,
    ).toHaveLength(0);
    expect(
      (
        await retention.listDeleted(admin(), {
          deletedFrom: new Date(Date.now() + 60_000),
        })
      ).items,
    ).toHaveLength(0);

    const page = await retention.listDeleted(admin(), {}, null, 1);
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeTruthy();
    expect(
      (await retention.listDeleted(admin(), {}, page.nextCursor, 1)).items[0]
        .id,
    ).not.toBe(page.items[0].id);

    const full = await retention.getDeleted(admin(), all.items[0].id);
    expect((full.snapshot as { echoes: unknown[] }).echoes).toHaveLength(0);
    await expect(
      retention.getDeleted(admin(), new Types.ObjectId().toString()),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));
  });

  it("answers only to an admin or system actor", async () => {
    await expect(
      retention.listDeleted({ kind: "user", id: new Types.ObjectId() }),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));
  });
});

describe("restoreDeleted (AC-10, AC-17)", () => {
  it("brings a Moment back with the same ids, Echoes, Keepsakes and Companions, and sets restoredAt last", async () => {
    const { a, b, id } = await setup();
    const saved = await addEcho(b, id);
    const before = await moments.getMoment(a, id);
    await moments.deleteMoment(a, id);
    const [row] = await archive();

    await retention.restoreDeleted(admin(), row._id.toString(), "test reason");

    const after = await moments.getMoment(a, id);
    expect(after.id).toBe(id);
    expect(after.companions.map((c) => c.id).sort()).toEqual(
      before.companions.map((c) => c.id).sort(),
    );
    expect(after.echoes.map((e) => e.id)).toEqual([saved.id]);
    expect(after.keepsakes).toHaveLength(3);
    const restored = (await archive())[0];
    expect(restored.restoredAt).toBeInstanceOf(Date);
    expect(restored.active).toBeUndefined();

    // Repeating is refused, not doubled, and a new delete makes a new row.
    await expect(
      retention.restoreDeleted(admin(), row._id.toString(), "test reason"),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_RESTORABLE"));
    await moments.deleteMoment(a, id);
    expect(await M.DeletedItem.countDocuments()).toBe(2);
  });

  it("refuses when a live row has the same id and removes nothing that was live", async () => {
    const { a, id } = await setup();
    await moments.deleteMoment(a, id);
    const [row] = await archive();
    await M.Moment.create({ ...row.snapshot.moment });
    await expect(
      retention.restoreDeleted(admin(), row._id.toString(), "test reason"),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_RESTORABLE"));
    expect(await M.Moment.countDocuments()).toBe(1);
    expect(await M.Keepsake.countDocuments()).toBe(0);
  });

  it("removes what it inserted when it fails halfway, so a retry works", async () => {
    const { a, id } = await setup();
    await moments.deleteMoment(a, id);
    const [row] = await archive();
    const original = M.Keepsake.collection.insertOne.bind(
      M.Keepsake.collection,
    );
    let calls = 0;
    const spy = vi
      .spyOn(M.Keepsake.collection, "insertOne")
      .mockImplementation(((doc: never) => {
        calls += 1;
        if (calls === 2) return Promise.reject(new Error("boom"));
        return original(doc);
      }) as never);
    await expect(
      retention.restoreDeleted(admin(), row._id.toString(), "test reason"),
    ).rejects.toThrow("boom");
    spy.mockRestore();
    expect(await M.Moment.countDocuments()).toBe(0);
    expect(await M.Keepsake.countDocuments()).toBe(0);
    expect((await archive())[0].active).toBe(true);

    await retention.restoreDeleted(admin(), row._id.toString(), "test reason");
    expect(await M.Moment.countDocuments()).toBe(1);
    expect(await M.Keepsake.countDocuments()).toBe(3);
  });

  it("refuses a Moment whose author account is deleted", async () => {
    const { a, id } = await setup();
    await moments.deleteMoment(a, id);
    const [row] = await archive();
    await M.User.updateOne({ _id: a }, { $set: { deletedAt: new Date() } });
    await expect(
      retention.restoreDeleted(admin(), row._id.toString(), "test reason"),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_RESTORABLE"));
  });

  it("restores an Echo only while its Moment is live, and allows a deleted author", async () => {
    const { a, b, id } = await setup();
    const saved = await addEcho(b, id);
    await echoes.deleteEcho(b, saved.id);
    const [row] = await archive();
    await M.User.updateOne({ _id: b }, { $set: { deletedAt: new Date() } });
    await retention.restoreDeleted(admin(), row._id.toString(), "test reason");
    expect(await M.Echo.countDocuments()).toBe(1);

    await echoes.deleteEcho(a, saved.id);
    await moments.deleteMoment(a, id);
    const echoRow = (
      await M.DeletedItem.find({ kind: "echo", active: true }).lean()
    )[0];
    await expect(
      retention.restoreDeleted(admin(), echoRow._id.toString(), "test reason"),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_RESTORABLE"));
  });
});

describe("extendPurge (AC-11)", () => {
  it("moves the date later with a note, and refuses earlier, equal, past or no note", async () => {
    const { a, id } = await setup();
    await moments.deleteMoment(a, id);
    const [row] = await archive();
    const rowId = row._id.toString();
    const later = new Date(row.purgeAfter.getTime() + 24 * 60 * 60 * 1000);
    const bad = (d: Date, n = "legal") =>
      expect(retention.extendPurge(admin(), rowId, d, n)).rejects.toSatisfy(
        (e) => isDataError(e, "INVALID_DATE"),
      );

    await bad(new Date(row.purgeAfter.getTime() - 1000));
    await bad(row.purgeAfter);
    await bad(new Date(Date.now() - 1000));
    await bad(later, "  ");
    await bad(new Date("nope"));

    await retention.extendPurge(admin(), rowId, later, "police request");
    const [saved] = await archive();
    expect(saved.purgeAfter.getTime()).toBe(later.getTime());
    expect(saved.extensions).toHaveLength(1);
    expect(saved.extensions[0].note).toBe("police request");
    await bad(row.purgeAfter);
    await expect(
      retention.extendPurge(
        admin(),
        new Types.ObjectId().toString(),
        later,
        "x",
      ),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));
  });
});
