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

// New Moment actions (spec 0006) on an in memory MongoDB, with the session, storage and redirects swapped out.

let viewerId: string | null = null;
const objects = new Map<string, number>();
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () => (viewerId ? { id: viewerId } : null),
  verifySession: async () => {
    if (!viewerId) throw new Error("REDIRECT:/sign-in");
    return { id: viewerId };
  },
}));
vi.mock("@/lib/storage", () => ({
  objectSize: async (key: string) => objects.get(key) ?? null,
  deleteObjects: async () => undefined,
  signedPhotoUrl: async (key: string) => `https://storage.test/${key}`,
}));

let server: MongoMemoryServer;
let actions: typeof import("./moments");
let reservation: typeof import("@/lib/reservation");
let data: {
  friends: typeof import("@/lib/data/friends");
  moments: typeof import("@/lib/data/moments");
};
let M: Record<
  "User" | "Moment" | "Keepsake" | "Friendship" | "Notification",
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
  mongoose.Model<any>
>;

beforeAll(async () => {
  process.env.SESSION_SECRET =
    "a-test-secret-that-is-at-least-32-characters-long";
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  actions = await import("./moments");
  reservation = await import("@/lib/reservation");
  data = {
    friends: await import("@/lib/data/friends"),
    moments: await import("@/lib/data/moments"),
  };
  M = {
    User: (await import("@/models/user")).User,
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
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
  viewerId = null;
  objects.clear();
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
  await data.friends.requestFriend(a, b);
  await data.friends.respondFriend(b, a, true);
}

const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

function input(me: string, id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    token: reservation.makeReservation(me, id),
    title: "Beach day",
    year: "1998",
    month: "",
    day: "",
    companionIds: [] as string[],
    keepsakes: [] as unknown[],
    ...over,
  } as Parameters<typeof actions.createMomentAction>[0];
}

/** The path a successful save redirects to, or the returned result. */
async function run(args: Parameters<typeof actions.createMomentAction>[0]) {
  try {
    return await actions.createMomentAction(args);
  } catch (error) {
    const text = (error as Error).message;
    if (text.startsWith("REDIRECT:")) return text.slice("REDIRECT:".length);
    throw error;
  }
}

function photo(id: string, n: number, bytes = 1000) {
  const key = `moments/${id}/${uuid(n)}.jpg`;
  const thumbKey = `moments/${id}/${uuid(n)}-thumb.jpg`;
  objects.set(key, bytes);
  objects.set(thumbKey, 100);
  return { key, thumbKey, width: 800, height: 600, bytes };
}

describe("createMomentAction", () => {
  it("answers signed_out with no session, and does not redirect (AC-12)", async () => {
    const id = data.moments.reserveMomentId();
    expect(await run(input("64b000000000000000000001", id))).toEqual({
      status: "signed_out",
    });
  });

  it("saves with only a title and a year, author as the only Companion (AC-2)", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = data.moments.reserveMomentId();
    expect(await run(input(me, id))).toBe(`/moments/${id}?shared=1`);
    const moment = await data.moments.getMoment(me, id);
    expect(moment.eventDate).toBe("1998");
    expect(moment.companions.map((c) => c.id)).toEqual([me]);
  });

  it("builds the stored date from year, month and day (AC-3)", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = data.moments.reserveMomentId();
    await run(input(me, id, { year: "1998", month: "6", day: "5" }));
    expect((await data.moments.getMoment(me, id)).eventDate).toBe("1998-06-05");
  });

  it("refuses a day that does not exist, and years out of range (AC-3)", async () => {
    const me = await person("mee");
    viewerId = me;
    const a = data.moments.reserveMomentId();
    const bad = await run(
      input(me, a, { year: "2001", month: "2", day: "31" }),
    );
    expect(bad).toMatchObject({
      status: "error",
      fields: { date: expect.any(String) },
    });
    const b = data.moments.reserveMomentId();
    expect(await run(input(me, b, { year: "1849" }))).toMatchObject({
      status: "error",
      fields: { date: "Enter a year from 1850 to 2100." },
    });
    expect(await M.Moment.countDocuments()).toBe(0);
  });

  it("refuses a title or story over the limit instead of cutting it (AC-4)", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = data.moments.reserveMomentId();
    const result = await run(
      input(me, id, {
        title: "x".repeat(121),
        story: "y".repeat(5001),
        place: "z".repeat(121),
      }),
    );
    expect(result).toMatchObject({
      status: "error",
      fields: {
        title: expect.any(String),
        story: expect.any(String),
        place: expect.any(String),
      },
    });
    expect(await M.Moment.countDocuments()).toBe(0);
  });

  it("refuses a Moment with no photo, title or caption, and allows words only (spec 0014 AC-2, AC-3)", async () => {
    const me = await person("mee");
    viewerId = me;
    const empty = await run(
      input(me, data.moments.reserveMomentId(), { title: "   ", story: "  " }),
    );
    expect(empty).toMatchObject({
      status: "error",
      message: "Add a photo, a title or a caption to share.",
    });
    expect(await M.Moment.countDocuments()).toBe(0);
    const tooLong = await run(
      input(me, data.moments.reserveMomentId(), { title: "x".repeat(121) }),
    );
    expect(tooLong).toMatchObject({
      status: "error",
      fields: { title: "Use 120 characters or fewer." },
    });
    const id = data.moments.reserveMomentId();
    await run(input(me, id, { title: "", story: "Just words" })).catch(
      () => undefined,
    );
    expect((await M.Moment.findById(id))?.title).toBe("");
  });

  it("tags friends, tells them, and refuses a non friend sent directly (AC-5, AC-18)", async () => {
    const me = await person("mee");
    const friend = await person("pal");
    const stranger = await person("stranger");
    await befriend(me, friend);
    viewerId = me;

    const refused = await run(
      input(me, data.moments.reserveMomentId(), { companionIds: [stranger] }),
    );
    expect(refused).toMatchObject({ status: "error" });
    expect(await M.Moment.countDocuments()).toBe(0);

    const id = data.moments.reserveMomentId();
    await run(input(me, id, { companionIds: [friend] }));
    expect((await data.moments.getMoment(friend, id)).companions).toHaveLength(
      2,
    );
    const tagged = { type: "tagged_companion" };
    expect(
      await M.Notification.countDocuments({ recipientId: friend, ...tagged }),
    ).toBe(1);
    expect(
      await M.Notification.countDocuments({ recipientId: me, ...tagged }),
    ).toBe(0);
  });

  it("refuses a token for another person or another Moment id", async () => {
    const me = await person("mee");
    const other = await person("other");
    viewerId = me;
    const id = data.moments.reserveMomentId();
    const forOther = reservation.makeReservation(other, id);
    expect(await run(input(me, id, { token: forOther }))).toMatchObject({
      status: "error",
      message: expect.stringContaining("Start a new Moment"),
    });
    const wrongId = reservation.makeReservation(
      me,
      data.moments.reserveMomentId(),
    );
    expect(await run(input(me, id, { token: wrongId }))).toMatchObject({
      status: "error",
    });
    expect(await M.Moment.countDocuments()).toBe(0);
  });

  it("accepts an expired token when user and id match", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = data.moments.reserveMomentId();
    const old = reservation.makeReservation(me, id, Date.now() - 24 * 3600_000);
    expect(await run(input(me, id, { token: old }))).toBe(
      `/moments/${id}?shared=1`,
    );
  });

  it("saves photos in the order sent (AC-3)", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = data.moments.reserveMomentId();
    const first = photo(id, 1);
    const second = photo(id, 2);
    await run(input(me, id, { keepsakes: [second, first] }));
    const moment = await data.moments.getMoment(me, id);
    expect(moment.keepsakes.map((k) => k.key)).toEqual([second.key, first.key]);
  });

  it("names the photo that is missing or the wrong size and creates nothing (AC-7)", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = data.moments.reserveMomentId();
    const ok = photo(id, 1);
    const missing = photo(id, 2);
    objects.delete(missing.key);
    expect(await run(input(me, id, { keepsakes: [ok, missing] }))).toEqual({
      status: "error",
      message: "Photo 2 didn't finish uploading. Retry or remove it.",
      photoIndex: 1,
    });
    const wrongSize = { ...photo(id, 3), bytes: 999 };
    expect(await run(input(me, id, { keepsakes: [wrongSize] }))).toMatchObject({
      photoIndex: 0,
    });
    expect(await M.Moment.countDocuments()).toBe(0);
    expect(await M.Keepsake.countDocuments()).toBe(0);
  });

  it("refuses a photo key under another Moment id without asking storage (AC-10)", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = data.moments.reserveMomentId();
    const foreign = photo(data.moments.reserveMomentId(), 1);
    expect(await run(input(me, id, { keepsakes: [foreign] }))).toMatchObject({
      status: "error",
      photoIndex: 0,
    });
    expect(await M.Moment.countDocuments()).toBe(0);
  });

  it("makes exactly one Moment when saved twice, with and without photos (AC-11)", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = data.moments.reserveMomentId();
    const args = input(me, id, { keepsakes: [photo(id, 1)] });
    expect(await run(args)).toBe(`/moments/${id}?shared=1`);
    expect(await run(args)).toBe(`/moments/${id}?shared=1`);
    expect(await Promise.all([run(args), run(args)])).toEqual([
      `/moments/${id}?shared=1`,
      `/moments/${id}?shared=1`,
    ]);
    expect(await M.Moment.countDocuments()).toBe(1);
    expect(await M.Keepsake.countDocuments()).toBe(1);
  });

  it("does not open someone else's Moment on a repeat with their id (AC-11)", async () => {
    const me = await person("mee");
    const other = await person("other");
    viewerId = other;
    const id = data.moments.reserveMomentId();
    await run(input(other, id));
    viewerId = me;
    // A token for me and the other person's id is genuine, but the Moment is not mine.
    const result = await run(input(me, id));
    expect(result).toMatchObject({ status: "error" });
    expect(await M.Moment.countDocuments()).toBe(1);
  });
});

describe("createMomentAction with pending people (AC-9 to AC-11, AC-20)", () => {
  it("saves a person with a pending request as a pending tag, who cannot read the Moment", async () => {
    const me = await person("mee");
    const pal = await person("pal");
    await data.friends.requestFriend(me, pal);
    viewerId = me;
    const id = data.moments.reserveMomentId();
    expect(await run(input(me, id, { companionIds: [pal] }))).toBe(
      `/moments/${id}?shared=1`,
    );
    const mine = await data.moments.getMoment(me, id);
    expect(mine.companions.map((c) => c.id)).toEqual([me]);
    expect(mine.pendingPeople.map((p) => p.id)).toEqual([pal]);
    await expect(data.moments.getMoment(pal, id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(
      await M.Notification.countDocuments({
        recipientId: pal,
        type: "tagged_companion",
      }),
    ).toBe(0);
  });

  it("moves them to Companions with one notice when they accept, and shows no waiting line to others", async () => {
    const me = await person("mee");
    const pal = await person("pal");
    const other = await person("other");
    await befriend(me, other);
    await data.friends.requestFriend(me, pal);
    viewerId = me;
    const id = data.moments.reserveMomentId();
    await run(input(me, id, { companionIds: [pal, other] }));

    await data.friends.respondFriend(pal, me, true);
    const moment = await data.moments.getMoment(pal, id);
    expect(moment.companions.map((c) => c.id).sort()).toEqual(
      [me, other, pal].sort(),
    );
    expect(moment.pendingPeople).toEqual([]);
    expect((await data.moments.getMoment(other, id)).pendingPeople).toEqual([]);
    expect(
      await M.Notification.countDocuments({
        recipientId: pal,
        type: "tagged_companion",
      }),
    ).toBe(1);
  });

  it("names a stranger and a person you only received a request from, and creates nothing", async () => {
    const me = await person("mee");
    const stranger = await person("stranger");
    const asked = await person("asked");
    await data.friends.requestFriend(asked, me);
    viewerId = me;
    const result = await run(
      input(me, data.moments.reserveMomentId(), {
        companionIds: [stranger, asked],
      }),
    );
    expect(result).toMatchObject({
      status: "error",
      badPeople: [stranger, asked],
    });
    expect(await M.Moment.countDocuments()).toBe(0);
  });

  it("names a person whose request was cancelled before sharing", async () => {
    const me = await person("mee");
    const pal = await person("pal");
    await data.friends.requestFriend(me, pal);
    await data.friends.unfriend(me, pal);
    viewerId = me;
    const result = await run(
      input(me, data.moments.reserveMomentId(), { companionIds: [pal] }),
    );
    expect(result).toMatchObject({ status: "error", badPeople: [pal] });
  });
});

describe("deleteMomentAction", () => {
  it("lets the author delete and returns to the Hearth (AC-16)", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = data.moments.reserveMomentId();
    await run(input(me, id));
    await expect(actions.deleteMomentAction(id)).rejects.toThrow(
      "REDIRECT:/?deleted=1",
    );
    expect(await M.Moment.countDocuments()).toBe(0);
  });

  it("refuses a Companion who is not the author (AC-16)", async () => {
    const me = await person("mee");
    const friend = await person("pal");
    await befriend(me, friend);
    viewerId = me;
    const id = data.moments.reserveMomentId();
    await run(input(me, id, { companionIds: [friend] }));
    viewerId = friend;
    expect(await actions.deleteMomentAction(id)).toEqual({
      message: expect.any(String),
    });
    expect(await M.Moment.countDocuments()).toBe(1);
  });
});

describe("fullPhotoUrlAction", () => {
  it("signs only a key of a Moment the viewer can read (AC-15)", async () => {
    const me = await person("mee");
    const stranger = await person("stranger");
    viewerId = me;
    const id = data.moments.reserveMomentId();
    const p = photo(id, 1);
    await run(input(me, id, { keepsakes: [p] }));

    expect(await actions.fullPhotoUrlAction(id, p.key)).toBe(
      `https://storage.test/${p.key}`,
    );
    expect(await actions.fullPhotoUrlAction(id, p.thumbKey)).toBeNull();
    expect(
      await actions.fullPhotoUrlAction(id, "moments/other/x.jpg"),
    ).toBeNull();

    viewerId = stranger;
    expect(await actions.fullPhotoUrlAction(id, p.key)).toBeNull();
    viewerId = null;
    expect(await actions.fullPhotoUrlAction(id, p.key)).toBeNull();
  });
});

async function runUpdate(
  args: Parameters<typeof actions.updateMomentAction>[0],
) {
  try {
    return await actions.updateMomentAction(args);
  } catch (error) {
    const text = (error as Error).message;
    if (text.startsWith("REDIRECT:")) return text.slice("REDIRECT:".length);
    throw error;
  }
}

describe("updateMomentAction", () => {
  it("answers signed_out with no session", async () => {
    const id = data.moments.reserveMomentId();
    expect(await runUpdate(input("64b000000000000000000001", id))).toEqual({
      status: "signed_out",
    });
  });

  it("updates fields, reorders/adds/removes photos, and redirects to the Moment with ?edited=1", async () => {
    const me = await person("mee");
    const pal = await person("pal");
    await befriend(me, pal);
    viewerId = me;

    const id = data.moments.reserveMomentId();
    const p1 = photo(id, 1);
    const p2 = photo(id, 2);
    await run(
      input(me, id, { title: "First", story: "Old", keepsakes: [p1, p2] }),
    );

    const p3 = photo(id, 3);
    expect(
      await runUpdate(
        input(me, id, {
          title: "Edited",
          story: "New words",
          place: "Goa",
          year: "2021",
          month: "8",
          day: "15",
          companionIds: [pal],
          keepsakes: [p3, p1],
        }),
      ),
    ).toBe(`/moments/${id}?edited=1`);

    const moment = await data.moments.getMoment(me, id);
    expect(moment.title).toBe("Edited");
    expect(moment.story).toBe("New words");
    expect(moment.place).toBe("Goa");
    expect(moment.eventDate).toBe("2021-08-15");
    expect(moment.keepsakes.map((k) => k.key)).toEqual([p3.key, p1.key]);
    expect(moment.companions.map((c) => c.id).sort()).toEqual([me, pal].sort());
    expect(
      await M.Notification.countDocuments({
        recipientId: pal,
        type: "tagged_companion",
      }),
    ).toBe(1);
  });

  it("refuses a non-author, missing upload, invalid tag, or empty content", async () => {
    const me = await person("mee");
    const pal = await person("pal");
    const stranger = await person("stranger");
    await befriend(me, pal);
    viewerId = me;

    const id = data.moments.reserveMomentId();
    await run(input(me, id, { title: "Mine", companionIds: [pal] }));

    viewerId = pal;
    expect(
      await runUpdate(input(pal, id, { title: "Not mine" })),
    ).toMatchObject({
      status: "error",
      message: "This Moment is no longer available.",
    });

    viewerId = me;
    expect(
      await runUpdate(input(me, id, { title: "", story: "", keepsakes: [] })),
    ).toMatchObject({
      status: "error",
      message: "Add a photo, a title or a caption to save.".replace(
        "save",
        "share",
      ),
    });

    expect(
      await runUpdate(input(me, id, { companionIds: [stranger] })),
    ).toMatchObject({
      status: "error",
      badPeople: [stranger],
    });

    const missing = photo(id, 4);
    objects.delete(missing.key);
    expect(await runUpdate(input(me, id, { keepsakes: [missing] }))).toEqual({
      status: "error",
      message: "Photo 1 didn't finish uploading. Retry or remove it.",
      photoIndex: 0,
    });
  });
});
