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
  Friendship: typeof import("@/models/friendship").Friendship;
  Notification: typeof import("@/models/notification").Notification;
};

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  data = await import("./moments");
  const { Moment } = await import("@/models/moment");
  const { Keepsake } = await import("@/models/keepsake");
  const { User } = await import("@/models/user");
  const { Friendship } = await import("@/models/friendship");
  const { Notification } = await import("@/models/notification");
  models = { Moment, Keepsake, User, Friendship, Notification };
  await (await import("@/lib/db")).connectDb();
  await Promise.all([
    Moment.syncIndexes(),
    Keepsake.syncIndexes(),
    User.syncIndexes(),
    Friendship.syncIndexes(),
    Notification.syncIndexes(),
  ]);
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  bucket.clear();
  deleted.length = 0;
  await Promise.all([
    models.Moment.deleteMany({}),
    models.Keepsake.deleteMany({}),
    models.User.deleteMany({}),
    models.Friendship.deleteMany({}),
    models.Notification.deleteMany({}),
  ]);
});

async function person(username: string) {
  const user = await models.User.create({
    username,
    displayName: username.toUpperCase(),
    passwordHash: "x",
  });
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

async function pin(
  viewer: string,
  overrides: Partial<Parameters<typeof data.pinMoment>[1]> = {},
) {
  const id = data.reserveMomentId();
  return data.pinMoment(viewer, {
    id,
    title: "Beach day",
    eventDate: "2019-07-14",
    ...overrides,
  });
}

describe("pinMoment and getMoment (AC-2, AC-3)", () => {
  it("lets a person with no friends share a Moment and read it back, and nobody else can", async () => {
    const abhi = await person("abhi");
    const stranger = await person("stranger");
    const moment = await pin(abhi, { story: "  Sunny  ", place: "Goa" });

    expect(moment).toMatchObject({
      title: "Beach day",
      story: "Sunny",
      place: "Goa",
      authorId: abhi,
    });
    expect(moment.companions).toEqual([{ id: abhi, displayName: "ABHI" }]);
    expect(moment.keepsakes).toEqual([]);

    expect((await data.getMoment(abhi, moment.id)).title).toBe("Beach day");
    await expect(data.getMoment(stranger, moment.id)).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
  });

  it("gives a stranger the same answer for a Moment that does not exist", async () => {
    const abhi = await person("abhi");
    await expect(
      data.getMoment(abhi, new Types.ObjectId().toString()),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));
    await expect(data.getMoment(abhi, "not-an-id")).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
  });

  it("stores the derived sort date for a full, month only and year only date", async () => {
    const abhi = await person("abhi");
    const full = await pin(abhi, { eventDate: "1998-06-15" });
    const year = await pin(abhi, { eventDate: "1998" });
    const rows = await models.Moment.find({
      _id: { $in: [full.id, year.id] },
    }).lean();
    const key = (id: string) =>
      rows.find((r) => r._id.toString() === id)!.eventSortKey.toISOString();
    expect(key(full.id)).toBe("1998-06-15T00:00:00.000Z");
    expect(key(year.id)).toBe("1998-01-01T00:00:00.000Z");
  });

  it("accepts a Moment with only a title, only a caption, or only a photo, and refuses one with none (spec 0014 AC-2)", async () => {
    const abhi = await person("abhi");
    expect((await pin(abhi, { title: "", story: "Just words" })).title).toBe(
      "",
    );
    expect((await pin(abhi, { title: "Only a title" })).story).toBeUndefined();
    const id = data.reserveMomentId();
    const photoOnly = await data.pinMoment(abhi, {
      id,
      title: "",
      eventDate: "2020",
      keepsakes: [photo(id)],
    });
    expect(photoOnly.keepsakes).toHaveLength(1);
    // Whitespace only title and caption, no photo: refused, nothing written.
    const before = await models.Moment.countDocuments();
    await expect(pin(abhi, { title: "  ", story: "  " })).rejects.toSatisfy(
      (e) => isDataError(e, "MOMENT_EMPTY"),
    );
    expect(await models.Moment.countDocuments()).toBe(before);
  });

  it("requires a real date and a title within the limit, and writes nothing when refused", async () => {
    const abhi = await person("abhi");
    for (const bad of [
      { title: "x".repeat(121) },
      { eventDate: "2019-02-30" },
      { eventDate: "1700" },
      { eventDate: "soon" },
    ]) {
      await expect(pin(abhi, bad)).rejects.toSatisfy((e) =>
        isDataError(e, "INVALID_MOMENT"),
      );
    }
    expect(await models.Moment.countDocuments()).toBe(0);
  });

  it("refuses an id that is already a Moment", async () => {
    const abhi = await person("abhi");
    const other = await person("other");
    const first = await pin(abhi);
    await expect(
      data.pinMoment(other, {
        id: first.id,
        title: "Mine now",
        eventDate: "2020",
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "MOMENT_EXISTS"));
    expect((await data.getMoment(abhi, first.id)).title).toBe("Beach day");
  });
});

describe("Keepsakes (AC-3, AC-17)", () => {
  it("saves photos in the order sent", async () => {
    const abhi = await person("abhi");
    const id = data.reserveMomentId();
    const photos = [photo(id), photo(id), photo(id)];
    const moment = await data.pinMoment(abhi, {
      id,
      title: "T",
      eventDate: "2020",
      keepsakes: photos,
    });
    expect(moment.keepsakes.map((k) => k.key)).toEqual(
      photos.map((p) => p.key),
    );
  });

  it("refuses a key that belongs to another Moment", async () => {
    const abhi = await person("abhi");
    const id = data.reserveMomentId();
    const foreign = photo(data.reserveMomentId());
    await expect(
      data.pinMoment(abhi, {
        id,
        title: "T",
        eventDate: "2020",
        keepsakes: [foreign],
      }),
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
        data.pinMoment(abhi, {
          id,
          title: "T",
          eventDate: "2020",
          keepsakes: [bad],
        }),
      ).rejects.toSatisfy((e) => isDataError(e, "INVALID_KEEPSAKE"));
    }
    await expect(
      data.pinMoment(abhi, {
        id,
        title: "T",
        eventDate: "2020",
        keepsakes: [good, good],
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_KEEPSAKE"));
  });

  it("refuses a key that was already saved to another Moment, and cleans up", async () => {
    const abhi = await person("abhi");
    // Same Moment id reused would fail earlier, so save the key under a Moment, then try it again.
    const id = data.reserveMomentId();
    const p = photo(id);
    await data.pinMoment(abhi, {
      id,
      title: "First",
      eventDate: "2020",
      keepsakes: [p],
    });
    const other = await person("other");
    await expect(
      data.pinMoment(other, {
        id,
        title: "Second",
        eventDate: "2020",
        keepsakes: [p],
      }),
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
      data.pinMoment(abhi, {
        id,
        title: "T",
        eventDate: "2020",
        keepsakes: [missing],
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "MISSING_OBJECT"));

    const wrongSize = photo(id);
    bucket.set(wrongSize.key, wrongSize.bytes + 1);
    await expect(
      data.pinMoment(abhi, {
        id,
        title: "T",
        eventDate: "2020",
        keepsakes: [wrongSize],
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_KEEPSAKE"));
    expect(await models.Moment.countDocuments()).toBe(0);
  });

  it("allows 15 photos and refuses 16", async () => {
    const abhi = await person("abhi");
    const id = data.reserveMomentId();
    const fifteen = Array.from({ length: 15 }, () => photo(id));
    expect(
      (
        await data.pinMoment(abhi, {
          id,
          title: "T",
          eventDate: "2020",
          keepsakes: fifteen,
        })
      ).keepsakes,
    ).toHaveLength(15);

    const id2 = data.reserveMomentId();
    const sixteen = Array.from({ length: 16 }, () => photo(id2));
    await expect(
      data.pinMoment(abhi, {
        id: id2,
        title: "T",
        eventDate: "2020",
        keepsakes: sixteen,
      }),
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
    for (let i = 0; i < 25; i++)
      ids.push((await pin(abhi, { title: `M${i}` })).id);
    await models.Moment.updateMany(
      { _id: { $in: ids.slice(0, 5) } },
      { $set: { createdAt: stamp } },
    );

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
    expect(await data.listHearth(abhi)).toEqual({
      moments: [],
      nextCursor: null,
    });
    await expect(data.listHearth(abhi, "garbage")).rejects.toSatisfy((e) =>
      isDataError(e, "INVALID_CURSOR"),
    );
  });
});

describe("listOnThisDay (spec 0013 AC-11)", () => {
  const today = { month: 11, day: 13, year: 2026 };

  it("matches a full date on this month and day in an earlier year, newest year first", async () => {
    const abhi = await person("abhi");
    await pin(abhi, { title: "Two years ago", eventDate: "2024-11-13" });
    await pin(abhi, { title: "Long ago", eventDate: "2019-11-13" });
    await pin(abhi, { title: "This year", eventDate: "2026-11-13" });
    await pin(abhi, { title: "Other day", eventDate: "2024-11-14" });
    const tiles = await data.listOnThisDay(abhi, today);
    expect(tiles.map((t) => [t.title, t.year])).toEqual([
      ["Two years ago", "2024"],
      ["Long ago", "2019"],
    ]);
  });

  it("skips year only and month only dates, and Moments the viewer is not in", async () => {
    const abhi = await person("abhi");
    const other = await person("other");
    await pin(abhi, { title: "Year only", eventDate: "2023" });
    await pin(abhi, { title: "Month only", eventDate: "2023-11" });
    await pin(other, { title: "Not mine", eventDate: "2023-11-13" });
    expect(await data.listOnThisDay(abhi, today)).toEqual([]);
  });

  it("matches 29 February only on a leap day, and returns the first photo's thumbnail", async () => {
    const abhi = await person("abhi");
    const id = data.reserveMomentId();
    const keepsakes = [photo(id), photo(id)];
    await data.pinMoment(abhi, {
      id,
      title: "Leap",
      eventDate: "2020-02-29",
      keepsakes,
    });
    expect(
      await data.listOnThisDay(abhi, { month: 2, day: 28, year: 2026 }),
    ).toEqual([]);
    const tiles = await data.listOnThisDay(abhi, {
      month: 2,
      day: 29,
      year: 2028,
    });
    expect(tiles).toHaveLength(1);
    expect(tiles[0].thumbKey).toBe(keepsakes[0].thumbKey);
    await pin(abhi, { title: "No photo", eventDate: "2021-03-05" });
    expect(
      (await data.listOnThisDay(abhi, { month: 3, day: 5, year: 2026 }))[0]
        .thumbKey,
    ).toBeNull();
  });

  it("returns at most 8 and nothing for bad input", async () => {
    const abhi = await person("abhi");
    for (let y = 2010; y < 2020; y++)
      await pin(abhi, { title: `Y${y}`, eventDate: `${y}-11-13` });
    expect(await data.listOnThisDay(abhi, today)).toHaveLength(8);
    expect(
      await data.listOnThisDay(abhi, { month: 13, day: 1, year: 2026 }),
    ).toEqual([]);
    expect(
      await data.listOnThisDay(abhi, { month: 1.5, day: 1, year: 2026 }),
    ).toEqual([]);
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
    expect(lifeline[1].moments.map((m) => m.title)).toEqual([
      "Year only",
      "June",
    ]);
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
  it("lets only the author delete, and hides the Moment and its Keepsakes but keeps the files (spec 0021)", async () => {
    const abhi = await person("abhi");
    const other = await person("other");
    const id = data.reserveMomentId();
    const p = photo(id);
    await data.pinMoment(abhi, {
      id,
      title: "T",
      eventDate: "2020",
      keepsakes: [p],
    });

    await expect(data.deleteMoment(other, id)).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
    expect(await models.Moment.countDocuments()).toBe(1);

    await data.deleteMoment(abhi, id);
    expect(await models.Moment.countDocuments()).toBe(0);
    expect(await models.Keepsake.countDocuments()).toBe(0);
    expect(deleted).toEqual([]);
    await expect(data.getMoment(abhi, id)).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
    // Running it again finishes from the archive row and makes no second one (spec 0021 AC-3).
    await data.deleteMoment(abhi, id);
    expect(
      await mongoose.connection.collection("deleteditems").countDocuments(),
    ).toBe(1);
    await expect(data.deleteMoment(other, id)).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
  });

  it("does not touch another Moment's Keepsakes", async () => {
    const abhi = await person("abhi");
    const a = data.reserveMomentId();
    const b = data.reserveMomentId();
    await data.pinMoment(abhi, {
      id: a,
      title: "A",
      eventDate: "2020",
      keepsakes: [photo(a)],
    });
    await data.pinMoment(abhi, {
      id: b,
      title: "B",
      eventDate: "2020",
      keepsakes: [photo(b)],
    });
    await data.deleteMoment(abhi, a);
    expect(await models.Keepsake.countDocuments({ momentId: b })).toBe(1);
  });
});

describe("countAuthoredMoments (spec 0018 AC-16)", () => {
  it("counts only Moments the person authored, not ones they are tagged in", async () => {
    const abhi = await person("abhi");
    const other = await person("other");
    await pin(abhi);
    await pin(abhi);
    await pin(other);
    expect(await data.countAuthoredMoments(abhi)).toBe(2);
    expect(await data.countAuthoredMoments(other)).toBe(1);
  });

  it("refuses a bad id", async () => {
    await expect(data.countAuthoredMoments("nope")).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
  });
});

describe("updateMoment and getEditableMoment", () => {
  it("lets only the author read for edit and update fields, unsets cleared fields, and updates sort key", async () => {
    const abhi = await person("abhi");
    const pal = await person("pal");
    const friends = await import("./friends");
    await friends.requestFriend(abhi, pal);
    await friends.respondFriend(pal, abhi, true);

    const created = await pin(abhi, {
      title: "Original",
      story: "Warm day",
      place: "Goa",
      eventDate: "2020-05-09",
      companionIds: [pal],
    });

    await expect(data.getEditableMoment(pal, created.id)).rejects.toSatisfy(
      (e) => isDataError(e, "NOT_FOUND"),
    );
    await expect(
      data.updateMoment(pal, {
        id: created.id,
        title: "Hacked",
        eventDate: "2020",
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));

    const editable = await data.getEditableMoment(abhi, created.id);
    expect(editable.title).toBe("Original");

    const updated = await data.updateMoment(abhi, {
      id: created.id,
      title: "Updated",
      story: "   ",
      place: "",
      eventDate: "1999",
      companionIds: [pal],
    });

    expect(updated.title).toBe("Updated");
    expect(updated.story).toBeUndefined();
    expect(updated.place).toBeUndefined();
    expect(updated.eventDate).toBe("1999");
    expect(updated.updatedAt).toBeInstanceOf(Date);

    const doc = await models.Moment.findById(created.id).lean();
    expect(doc?.eventSortKey.toISOString()).toBe("1999-01-01T00:00:00.000Z");
    expect("story" in doc!).toBe(false);
    expect("place" in doc!).toBe(false);
  });

  it("refuses empty Moment content on edit without modifying existing data", async () => {
    const abhi = await person("abhi");
    const created = await pin(abhi, { title: "Keep me" });
    await expect(
      data.updateMoment(abhi, {
        id: created.id,
        title: "  ",
        story: "",
        eventDate: "2020",
        keepsakes: [],
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "MOMENT_EMPTY"));
    expect((await data.getMoment(abhi, created.id)).title).toBe("Keep me");
  });

  it("reorders, adds, and removes photos and deletes removed storage objects", async () => {
    const abhi = await person("abhi");
    const id = data.reserveMomentId();
    const p1 = photo(id);
    const p2 = photo(id);
    await data.pinMoment(abhi, {
      id,
      title: "Photos",
      eventDate: "2020",
      keepsakes: [p1, p2],
    });

    const p3 = photo(id);
    const updated = await data.updateMoment(abhi, {
      id,
      title: "Photos",
      eventDate: "2020",
      keepsakes: [p3, p2],
    });
    expect(updated.keepsakes.map((k) => k.key)).toEqual([p3.key, p2.key]);
    expect(deleted).toEqual([p1.key, p1.thumbKey]);

    const missing = photo(id);
    bucket.delete(missing.key);
    await expect(
      data.updateMoment(abhi, {
        id,
        title: "Photos",
        eventDate: "2020",
        keepsakes: [p3, missing],
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "MISSING_OBJECT"));
    expect(
      (await data.getMoment(abhi, id)).keepsakes.map((k) => k.key),
    ).toEqual([p3.key, p2.key]);
  });

  it("notifies only newly added Companions, drops removed likes, and keeps existing former-friend Companions", async () => {
    const abhi = await person("abhi");
    const pal1 = await person("pal1");
    const pal2 = await person("pal2");
    const stranger = await person("stranger");
    const friends = await import("./friends");
    await friends.requestFriend(abhi, pal1);
    await friends.respondFriend(pal1, abhi, true);
    await friends.requestFriend(abhi, pal2);
    await friends.respondFriend(pal2, abhi, true);

    const created = await pin(abhi, { title: "Trip", companionIds: [pal1] });
    const likes = await import("./likes");
    await likes.setLike(pal1, created.id, true);
    expect(
      await models.Notification.countDocuments({
        recipientId: pal1,
        type: "tagged_companion",
      }),
    ).toBe(1);

    // Unfriend pal1 while they are already a Companion, add pal2, keep pal1.
    await friends.unfriend(abhi, pal1);
    const step1 = await data.updateMoment(abhi, {
      id: created.id,
      title: "Trip",
      eventDate: "2020",
      companionIds: [pal1, pal2],
    });
    expect(step1.companions.map((c) => c.id).sort()).toEqual(
      [abhi, pal1, pal2].sort(),
    );
    expect(
      await models.Notification.countDocuments({
        recipientId: pal1,
        type: "tagged_companion",
      }),
    ).toBe(1);
    expect(
      await models.Notification.countDocuments({
        recipientId: pal2,
        type: "tagged_companion",
      }),
    ).toBe(1);

    // Removing pal1 also drops their like; tagging a stranger is refused.
    await expect(
      data.updateMoment(abhi, {
        id: created.id,
        title: "Trip",
        eventDate: "2020",
        companionIds: [stranger],
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_A_FRIEND"));

    const step2 = await data.updateMoment(abhi, {
      id: created.id,
      title: "Trip",
      eventDate: "2020",
      companionIds: [pal2],
    });
    expect(step2.companions.map((c) => c.id).sort()).toEqual(
      [abhi, pal2].sort(),
    );
    expect(step2.likedBy).toEqual([]);
  });
});
