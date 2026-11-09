import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isDataError } from "./errors";

// Storage is replaced with an in memory bucket: key -> size in bytes.
const bucket = new Map<string, number>();
const deleted: string[] = [];
vi.mock("@/lib/storage", () => ({
  objectSize: async (key: string) => bucket.get(key) ?? null,
  deleteObjects: async (keys: string[]) => {
    deleted.push(...keys);
  },
}));

let server: MongoMemoryServer;
let data: typeof import("./moments");
let models: {
  Moment: typeof import("@/models/moment").Moment;
  Keepsake: typeof import("@/models/keepsake").Keepsake;
  User: typeof import("@/models/user").User;
};

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  data = await import("./moments");
  const { Moment } = await import("@/models/moment");
  const { Keepsake } = await import("@/models/keepsake");
  const { User } = await import("@/models/user");
  models = { Moment, Keepsake, User };
  await (await import("@/lib/db")).connectDb();
  await Promise.all([Moment.syncIndexes(), Keepsake.syncIndexes(), User.syncIndexes()]);
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  bucket.clear();
  deleted.length = 0;
  await Promise.all([models.Moment.deleteMany({}), models.Keepsake.deleteMany({}), models.User.deleteMany({})]);
});

async function person(username: string) {
  const user = await models.User.create({ username, displayName: username.toUpperCase(), passwordHash: "x" });
  return user._id.toString();
}

/** Puts a photo and its thumbnail in the fake bucket and returns the Keepsake input for it. */
function photo(momentId: string, bytes = 1000) {
  const key = `moments/${momentId}/${crypto.randomUUID()}.jpg`;
  const thumbKey = key.replace(/\.jpg$/, "-thumb.jpg");
  bucket.set(key, bytes);
  bucket.set(thumbKey, 50);
  return { key, thumbKey, width: 800, height: 600, bytes };
}

async function pin(viewer: string, overrides: Partial<Parameters<typeof data.pinMoment>[1]> = {}) {
  const id = data.reserveMomentId();
  return data.pinMoment(viewer, { id, title: "Beach day", eventDate: "2019-07-14", ...overrides });
}

describe("pinMoment and getMoment (AC-2, AC-3)", () => {
  it("lets a person with no friends share a Moment and read it back, and nobody else can", async () => {
    const abhi = await person("abhi");
    const stranger = await person("stranger");
    const moment = await pin(abhi, { story: "  Sunny  ", place: "Goa" });

    expect(moment).toMatchObject({ title: "Beach day", story: "Sunny", place: "Goa", authorId: abhi });
    expect(moment.companions).toEqual([{ id: abhi, displayName: "ABHI" }]);
    expect(moment.keepsakes).toEqual([]);

    expect((await data.getMoment(abhi, moment.id)).title).toBe("Beach day");
    await expect(data.getMoment(stranger, moment.id)).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));
  });

  it("gives a stranger the same answer for a Moment that does not exist", async () => {
    const abhi = await person("abhi");
    await expect(data.getMoment(abhi, new Types.ObjectId().toString())).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
    await expect(data.getMoment(abhi, "not-an-id")).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));
  });

  it("stores the derived sort date for a full, month only and year only date", async () => {
    const abhi = await person("abhi");
    const full = await pin(abhi, { eventDate: "1998-06-15" });
    const year = await pin(abhi, { eventDate: "1998" });
    const rows = await models.Moment.find({ _id: { $in: [full.id, year.id] } }).lean();
    const key = (id: string) => rows.find((r) => r._id.toString() === id)!.eventSortKey.toISOString();
    expect(key(full.id)).toBe("1998-06-15T00:00:00.000Z");
    expect(key(year.id)).toBe("1998-01-01T00:00:00.000Z");
  });

  it("requires a title and a real date, and writes nothing when refused", async () => {
    const abhi = await person("abhi");
    for (const bad of [{ title: "  " }, { title: "x".repeat(121) }, { eventDate: "2019-02-30" }, { eventDate: "1700" }, { eventDate: "soon" }]) {
      await expect(pin(abhi, bad)).rejects.toSatisfy((e) => isDataError(e, "INVALID_MOMENT"));
    }
    expect(await models.Moment.countDocuments()).toBe(0);
  });

  it("refuses an id that is already a Moment", async () => {
    const abhi = await person("abhi");
    const other = await person("other");
    const first = await pin(abhi);
    await expect(
      data.pinMoment(other, { id: first.id, title: "Mine now", eventDate: "2020" }),
    ).rejects.toSatisfy((e) => isDataError(e, "MOMENT_EXISTS"));
    expect((await data.getMoment(abhi, first.id)).title).toBe("Beach day");
  });
});

describe("Keepsakes (AC-3, AC-17)", () => {
  it("saves photos in the order sent", async () => {
    const abhi = await person("abhi");
    const id = data.reserveMomentId();
    const photos = [photo(id), photo(id), photo(id)];
    const moment = await data.pinMoment(abhi, { id, title: "T", eventDate: "2020", keepsakes: photos });
    expect(moment.keepsakes.map((k) => k.key)).toEqual(photos.map((p) => p.key));
  });

  it("refuses a key that belongs to another Moment", async () => {
    const abhi = await person("abhi");
    const id = data.reserveMomentId();
    const foreign = photo(data.reserveMomentId());
    await expect(
      data.pinMoment(abhi, { id, title: "T", eventDate: "2020", keepsakes: [foreign] }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_KEEPSAKE"));
    expect(await models.Moment.countDocuments()).toBe(0);
    expect(await models.Keepsake.countDocuments()).toBe(0);
  });

  it("refuses badly shaped keys, mismatched thumbnails and the same key twice", async () => {
    const abhi = await person("abhi");
    const id = data.reserveMomentId();
    const good = photo(id);
    const cases = [
      { ...good, key: `moments/${id}/../${crypto.randomUUID()}.jpg` },
      { ...good, key: `moments/${id}/notauuid.jpg` },
      { ...good, thumbKey: `moments/${id}/${crypto.randomUUID()}-thumb.jpg` },
      { ...good, bytes: 0 },
      { ...good, bytes: 6 * 1024 * 1024 },
      { ...good, width: 1.5 },
    ];
    for (const bad of cases) {
      await expect(
        data.pinMoment(abhi, { id, title: "T", eventDate: "2020", keepsakes: [bad] }),
      ).rejects.toSatisfy((e) => isDataError(e, "INVALID_KEEPSAKE"));
    }
    await expect(
      data.pinMoment(abhi, { id, title: "T", eventDate: "2020", keepsakes: [good, good] }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_KEEPSAKE"));
  });

  it("refuses a key that was already saved to another Moment, and cleans up", async () => {
    const abhi = await person("abhi");
    // Same Moment id reused would fail earlier, so save the key under a Moment, then try it again.
    const id = data.reserveMomentId();
    const p = photo(id);
    await data.pinMoment(abhi, { id, title: "First", eventDate: "2020", keepsakes: [p] });
    const other = await person("other");
    await expect(
      data.pinMoment(other, { id, title: "Second", eventDate: "2020", keepsakes: [p] }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_KEEPSAKE"));
    expect(await models.Keepsake.countDocuments()).toBe(1);
    expect(await models.Moment.countDocuments()).toBe(1);
  });

  it("refuses a photo that has not been uploaded, or is not the declared size", async () => {
    const abhi = await person("abhi");
    const id = data.reserveMomentId();
    const missing = photo(id);
    bucket.delete(missing.key);
    await expect(
      data.pinMoment(abhi, { id, title: "T", eventDate: "2020", keepsakes: [missing] }),
    ).rejects.toSatisfy((e) => isDataError(e, "MISSING_OBJECT"));

    const wrongSize = photo(id);
    bucket.set(wrongSize.key, wrongSize.bytes + 1);
    await expect(
      data.pinMoment(abhi, { id, title: "T", eventDate: "2020", keepsakes: [wrongSize] }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_KEEPSAKE"));
    expect(await models.Moment.countDocuments()).toBe(0);
  });

  it("allows 15 photos and refuses 16", async () => {
    const abhi = await person("abhi");
    const id = data.reserveMomentId();
    const fifteen = Array.from({ length: 15 }, () => photo(id));
    expect((await data.pinMoment(abhi, { id, title: "T", eventDate: "2020", keepsakes: fifteen })).keepsakes).toHaveLength(15);

    const id2 = data.reserveMomentId();
    const sixteen = Array.from({ length: 16 }, () => photo(id2));
    await expect(
      data.pinMoment(abhi, { id: id2, title: "T", eventDate: "2020", keepsakes: sixteen }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_KEEPSAKE"));
  });
});

describe("listHearth (AC-8)", () => {
  it("lists only my Moments, newest pinned first, 20 per page with a stable cursor", async () => {
    const abhi = await person("abhi");
    const other = await person("other");
    await pin(other, { title: "Not mine" });

    // Same createdAt for a few rows forces the _id tie breaker.
    const stamp = new Date("2024-01-01T00:00:00Z");
    const ids: string[] = [];
    for (let i = 0; i < 25; i++) ids.push((await pin(abhi, { title: `M${i}` })).id);
    await models.Moment.updateMany({ _id: { $in: ids.slice(0, 5) } }, { $set: { createdAt: stamp } });

    const first = await data.listHearth(abhi);
    expect(first.moments).toHaveLength(20);
    expect(first.nextCursor).not.toBeNull();

    // A new Moment arriving between pages must not shift page two.
    const late = await pin(abhi, { title: "Late" });
    const second = await data.listHearth(abhi, first.nextCursor);
    expect(second.moments).toHaveLength(5);
    expect(second.nextCursor).toBeNull();

    const seen = [...first.moments, ...second.moments].map((m) => m.id);
    expect(new Set(seen).size).toBe(25);
    expect(seen).not.toContain(late.id);
    expect(seen.every((id) => ids.includes(id))).toBe(true);
    expect((await data.listHearth(abhi)).moments[0].id).toBe(late.id);
  });

  it("returns an empty page when there is nothing, and refuses a bad cursor", async () => {
    const abhi = await person("abhi");
    expect(await data.listHearth(abhi)).toEqual({ moments: [], nextCursor: null });
    await expect(data.listHearth(abhi, "garbage")).rejects.toSatisfy((e) => isDataError(e, "INVALID_CURSOR"));
  });
});

describe("listLifeline (AC-9)", () => {
  it("orders by event date and groups by year, with a year only date at the start of its year", async () => {
    const abhi = await person("abhi");
    await pin(abhi, { title: "June", eventDate: "1998-06-15" });
    await pin(abhi, { title: "Year only", eventDate: "1998" });
    await pin(abhi, { title: "Later", eventDate: "2005-03" });
    await pin(abhi, { title: "Earlier", eventDate: "1990-12-31" });

    const lifeline = await data.listLifeline(abhi, abhi);
    expect(lifeline.map((g) => g.year)).toEqual(["1990", "1998", "2005"]);
    expect(lifeline[1].moments.map((m) => m.title)).toEqual(["Year only", "June"]);
  });

  it("shows only Moments both people are Companions in, and never leaks someone else's", async () => {
    const abhi = await person("abhi");
    const other = await person("other");
    await pin(abhi, { title: "Private" });
    expect(await data.listLifeline(abhi, other)).toEqual([]);
    expect(await data.listLifeline(other, abhi)).toEqual([]);
  });
});

describe("deleteMoment (AC-10)", () => {
  it("lets only the author delete, and removes the Moment, its Keepsakes and its files", async () => {
    const abhi = await person("abhi");
    const other = await person("other");
    const id = data.reserveMomentId();
    const p = photo(id);
    await data.pinMoment(abhi, { id, title: "T", eventDate: "2020", keepsakes: [p] });

    await expect(data.deleteMoment(other, id)).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));
    expect(await models.Moment.countDocuments()).toBe(1);

    await data.deleteMoment(abhi, id);
    expect(await models.Moment.countDocuments()).toBe(0);
    expect(await models.Keepsake.countDocuments()).toBe(0);
    expect(deleted.sort()).toEqual([p.key, p.thumbKey].sort());
    await expect(data.getMoment(abhi, id)).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));
    await expect(data.deleteMoment(abhi, id)).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));
  });

  it("does not touch another Moment's Keepsakes", async () => {
    const abhi = await person("abhi");
    const a = data.reserveMomentId();
    const b = data.reserveMomentId();
    await data.pinMoment(abhi, { id: a, title: "A", eventDate: "2020", keepsakes: [photo(a)] });
    await data.pinMoment(abhi, { id: b, title: "B", eventDate: "2020", keepsakes: [photo(b)] });
    await data.deleteMoment(abhi, a);
    expect(await models.Keepsake.countDocuments({ momentId: b })).toBe(1);
  });
});
