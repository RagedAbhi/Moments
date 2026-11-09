import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MESSAGES } from "@/lib/messages";

// The inbox actions (spec 0011 AC-3, AC-6, AC-7, AC-13) on an in memory MongoDB, with the session and cache swapped out.

let viewerId: string | null = null;
const revalidate = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidate(...args) }));
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () => (viewerId ? { id: viewerId } : null),
  verifySession: async () => ({ id: viewerId }),
}));

let server: MongoMemoryServer;
let actions: typeof import("./notifications");
let Notification: mongoose.Model<unknown>;
let User: mongoose.Model<unknown>;

beforeAll(async () => {
  process.env.SESSION_SECRET = "a-test-secret-that-is-at-least-32-characters-long";
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  actions = await import("./notifications");
  Notification = (await import("@/models/notification")).Notification as unknown as mongoose.Model<unknown>;
  User = (await import("@/models/user")).User as unknown as mongoose.Model<unknown>;
  await (await import("@/lib/db")).connectDb();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  viewerId = null;
  revalidate.mockClear();
  await Promise.all([Notification.deleteMany({}), User.deleteMany({})]);
});

async function person(username: string) {
  const user = await User.create({ username: username.padEnd(3, "_"), displayName: username.toUpperCase(), passwordHash: "x" });
  return String((user as { _id: unknown })._id);
}

const row = (recipientId: string, actorId: string, extra: Record<string, unknown> = {}) =>
  Notification.create({ recipientId, actorId, type: "friend_request", ...extra });

describe("inbox actions", () => {
  it("gives a signed out person data back, not a redirect", async () => {
    expect(await actions.loadNotificationsAction("x")).toEqual({ status: "signed_out" });
    expect(await actions.markReadAction("x")).toEqual({ status: "signed_out" });
    expect(await actions.markAllReadAction()).toEqual({ status: "signed_out" });
  });

  it("loads the next page, and answers a forged cursor with a fixed message", async () => {
    const me = await person("me");
    const other = await person("other");
    for (let i = 0; i < 22; i++) await row(me, other, { createdAt: new Date(1_700_000_000_000 + i) });
    viewerId = me;

    const first = await (await import("@/lib/data/notifications")).listNotifications(me);
    const more = await actions.loadNotificationsAction(first.nextCursor as string);
    expect(more).toMatchObject({ status: "ok", nextCursor: null });
    if (more.status === "ok") {
      expect(more.notifications).toHaveLength(2);
      expect(more.notifications[0]).toMatchObject({ actorName: "OTHER", type: "friend_request", read: false });
      expect(typeof more.notifications[0].createdAt).toBe("string");
    }
    expect(await actions.loadNotificationsAction("junk")).toEqual({ status: "error", message: MESSAGES.notificationsFailed });
    expect(await actions.loadNotificationsAction("")).toEqual({ status: "error", message: MESSAGES.notificationsFailed });
  });

  it("marks one of your own rows read, refreshes the layout, and ignores someone else's", async () => {
    const me = await person("me");
    const other = await person("other");
    const mine = await row(me, other);
    const theirs = await row(other, me);
    viewerId = me;

    expect(await actions.markReadAction(String(theirs._id))).toEqual({ status: "ok", marked: 0 });
    expect(await actions.markReadAction(String(mine._id))).toEqual({ status: "ok", marked: 1 });
    expect(revalidate).toHaveBeenCalledWith("/", "layout");
    expect(await Notification.countDocuments({ recipientId: me, readAt: null })).toBe(0);
    expect(await Notification.countDocuments({ recipientId: other, readAt: null })).toBe(1);
    expect(await actions.markReadAction("")).toMatchObject({ status: "error" });
  });

  it("marks everything read for the viewer only", async () => {
    const me = await person("me");
    const other = await person("other");
    await row(me, other);
    await row(me, other);
    await row(other, me);
    viewerId = me;

    expect(await actions.markAllReadAction()).toEqual({ status: "ok", marked: 2 });
    expect(revalidate).toHaveBeenCalledWith("/", "layout");
    expect(await Notification.countDocuments({ recipientId: other, readAt: null })).toBe(1);
  });
});
