import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The Hearth's "Show more" (scope 6, spec 0002 AC-8) on an in memory MongoDB, with session and storage swapped out.

let viewerId: string | null = null;
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () => (viewerId ? { id: viewerId } : null),
}));
vi.mock("@/lib/storage", () => ({
  signedPhotoUrl: async (key: string) => `https://storage.test/${key}`,
  objectSize: async () => null,
  deleteObjects: async () => undefined,
}));

let server: MongoMemoryServer;
let actions: typeof import("./hearth");
let hearth: typeof import("@/lib/hearth");
let moments: typeof import("@/lib/data/moments");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "Moment" | "Keepsake", mongoose.Model<any>>;

beforeAll(async () => {
  process.env.SESSION_SECRET = "a-test-secret-that-is-at-least-32-characters-long";
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  actions = await import("./hearth");
  hearth = await import("@/lib/hearth");
  moments = await import("@/lib/data/moments");
  M = {
    User: (await import("@/models/user")).User,
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
  };
  await (await import("@/lib/db")).connectDb();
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
  const user = await M.User.create({ username, displayName: username.toUpperCase(), passwordHash: "x" });
  return user._id.toString() as string;
}

async function share(authorId: string, title: string) {
  return moments.pinMoment(authorId, { id: moments.reserveMomentId(), title, eventDate: "2024-05-01" });
}

describe("loadMoreHearthAction", () => {
  it("answers a signed out caller with data, not a redirect", async () => {
    expect(await actions.loadMoreHearthAction("anything")).toEqual({ status: "signed_out" });
  });

  it("refuses a bad cursor with the generic message", async () => {
    viewerId = await person("abhi");
    expect(await actions.loadMoreHearthAction("garbage")).toMatchObject({ status: "error" });
    expect(await actions.loadMoreHearthAction("")).toMatchObject({ status: "error" });
  });

  it("returns the next page of only the viewer's own Moments", async () => {
    const me = await person("abhi");
    const other = await person("zed");
    for (let i = 0; i < 22; i++) await share(me, `Mine ${i}`);
    await share(other, "Not mine");
    viewerId = me;

    const first = await moments.listHearth(me, null, 10);
    expect(first.nextCursor).not.toBeNull();
    const result = await actions.loadMoreHearthAction(first.nextCursor!);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.posts).toHaveLength(10);
    expect(result.nextCursor).not.toBeNull();
    expect(result.posts.map((p) => p.title)).not.toContain("Not mine");
  });
});

async function posts(me: string) {
  const feed = await import("@/lib/data/feed");
  const page = (await moments.listHearth(me)).moments;
  return hearth.toFeedPosts(me, await feed.describePosts(me, page));
}

describe("toFeedPosts", () => {
  it("signs the first photo full size and the rest as thumbnails, in order, with their shape", async () => {
    const me = await person("abhi");
    const id = moments.reserveMomentId();
    const key = (n: number) => `moments/${id}/${n}.jpg`;
    // Keepsake rows are written straight to the collection, so no real upload is needed.
    await M.Moment.create({
      _id: id,
      title: "Beach day",
      eventDate: "2024-05-01",
      eventSortKey: new Date("2024-05-01"),
      authorId: me,
      companionIds: [me],
      pendingCompanionIds: [],
      createdAt: new Date(),
    });
    for (const n of [1, 2, 3]) {
      await M.Keepsake.create({
        momentId: id,
        echoId: null,
        uploaderId: me,
        key: key(n),
        thumbKey: `moments/${id}/thumb-${n}.jpg`,
        width: 10,
        height: 10,
        bytes: 10,
        createdAt: new Date(),
      });
    }

    const [post] = await posts(me);
    expect(post.href).toBe(`/moments/${id}`);
    expect(post.photos).toHaveLength(3);
    expect(post.photos[0]).toMatchObject({ url: `https://storage.test/${key(1)}`, width: 10, height: 10 });
    expect(post.photos[1].url).toBe(`https://storage.test/moments/${id}/thumb-2.jpg`);
    expect(post.author.id).toBe(me);
    expect(post.relation).toBe("friend");
    expect(post.likedBy).toEqual([]);
    expect(post.viewerLiked).toBe(false);
  });

  it("has no photos for a Moment without any", async () => {
    const me = await person("abhi");
    await share(me, "No photos");
    const [post] = await posts(me);
    expect(post.photos).toEqual([]);
  });
});
