import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0020 AC-4 to AC-6, AC-8, AC-12: sharing a Moment with people to invite by email. Real in memory MongoDB;
// the session, storage, mail service and redirects are replaced.

let viewerId: string | null = null;
const objects = new Map<string, number>();
const sendInviteEmail = vi.fn<(mail: Record<string, unknown>) => Promise<void>>();
const readObject = vi.fn<(key: string) => Promise<Buffer>>();

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () => (viewerId ? { id: viewerId, displayName: "Mee Person" } : null),
  verifySession: async () => ({ id: viewerId, displayName: "Mee Person" }),
}));
vi.mock("@/lib/storage", () => ({
  objectSize: async (key: string) => objects.get(key) ?? null,
  deleteObjects: async () => undefined,
  signedPhotoUrl: async (key: string) => `https://storage.test/${key}`,
  readObject: (key: string) => readObject(key),
}));
vi.mock("@/lib/email", () => ({
  sendInviteEmail: (mail: Record<string, unknown>) => sendInviteEmail(mail),
  EmailSendError: class EmailSendError extends Error {},
}));

let server: MongoMemoryServer;
let actions: typeof import("./moments");
let reservation: typeof import("@/lib/reservation");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "Moment" | "Keepsake" | "Invite" | "Friendship" | "Notification" | "DailyAttempt", mongoose.Model<any>>;

beforeAll(async () => {
  process.env.SESSION_SECRET = "a-test-secret-that-is-at-least-32-characters-long";
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  actions = await import("./moments");
  reservation = await import("@/lib/reservation");
  M = {
    User: (await import("@/models/user")).User,
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
    Invite: (await import("@/models/invite")).Invite,
    Friendship: (await import("@/models/friendship")).Friendship,
    Notification: (await import("@/models/notification")).Notification,
    DailyAttempt: (await import("@/models/daily-attempt")).DailyAttempt,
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
  sendInviteEmail.mockReset();
  sendInviteEmail.mockResolvedValue(undefined);
  readObject.mockReset();
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
});

async function person(username: string, email?: string) {
  const user = await M.User.create({
    username,
    displayName: username.toUpperCase(),
    passwordHash: "x",
    ...(email ? { email, emailVerifiedAt: new Date() } : {}),
  });
  return user._id.toString() as string;
}

const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const newId = () => new mongoose.Types.ObjectId().toString();

function input(me: string, id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    token: reservation.makeReservation(me, id),
    title: "Beach day",
    year: "2019",
    month: "6",
    day: "12",
    companionIds: [] as string[],
    keepsakes: [] as unknown[],
    ...over,
  } as Parameters<typeof actions.createMomentAction>[0];
}

function photo(id: string, n: number, bytes = 1000) {
  const key = `moments/${id}/${uuid(n)}.jpg`;
  const thumbKey = `moments/${id}/${uuid(n)}-thumb.jpg`;
  objects.set(key, bytes);
  objects.set(thumbKey, 100);
  return { key, thumbKey, width: 800, height: 600, bytes };
}

/** A save that ends in a redirect reports the path it went to. */
async function run(args: Parameters<typeof actions.createMomentAction>[0]) {
  try {
    return await actions.createMomentAction(args);
  } catch (error) {
    const text = (error as Error).message;
    if (text.startsWith("REDIRECT:")) return text.slice("REDIRECT:".length);
    throw error;
  }
}

describe("createMomentAction with inviteEmails", () => {
  it("saves the Moment, then mails each invitee and keeps a pending invite on the Moment", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = newId();
    const jpeg = await sharp({ create: { width: 90, height: 60, channels: 3, background: { r: 10, g: 90, b: 200 } } }).jpeg().toBuffer();
    readObject.mockResolvedValue(jpeg);

    const result = await run(input(me, id, { keepsakes: [photo(id, 1)], inviteEmails: ["pal@example.com"] }));

    expect(result).toMatchObject({ status: "shared", path: `/?shared=${id}` });
    const results = (result as { inviteResults: Array<{ status: string; email: string }> }).inviteResults;
    expect(results).toEqual([expect.objectContaining({ status: "sent", email: "pal@example.com" })]);

    const moment = await M.Moment.findById(id).lean();
    expect(moment.pendingInviteIds).toHaveLength(1);
    expect(moment.companionIds.map(String)).toEqual([me]); // the invitee has no access yet

    // The second email: the Moment's date and a blurred picture, from the small copy.
    const mail = sendInviteEmail.mock.calls[0][0];
    expect(mail).toMatchObject({ to: "pal@example.com", inviterName: "Mee Person" });
    expect(String(mail.momentDate)).toContain("2019");
    expect(Buffer.isBuffer(mail.photo)).toBe(true);
    expect(readObject).toHaveBeenCalledWith(expect.stringContaining("-thumb.jpg"));
  });

  it("still redirects as before when there are no invitees", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = newId();
    expect(await run(input(me, id))).toBe(`/?shared=${id}`);
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });

  it("sends the same email with no picture when the Moment has no photo", async () => {
    const me = await person("mee");
    viewerId = me;
    await run(input(me, newId(), { inviteEmails: ["pal@example.com"] }));
    const mail = sendInviteEmail.mock.calls[0][0];
    expect(mail.photo).toBeUndefined();
    expect(mail.momentDate).toBeTruthy();
    expect(readObject).not.toHaveBeenCalled();
  });

  it("keeps the Moment when the mail fails, and reports which invite to try again", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = newId();
    sendInviteEmail.mockRejectedValue(new Error("mail down"));

    const result = await run(input(me, id, { inviteEmails: ["pal@example.com", "other@example.com"] }));
    const results = (result as { inviteResults: Array<{ status: string; inviteId?: string }> }).inviteResults;
    expect(results.map((r) => r.status)).toEqual(["failed", "failed"]);
    expect(results.every((r) => r.inviteId)).toBe(true);
    expect(await M.Moment.countDocuments({ _id: id })).toBe(1);
    expect((await M.Moment.findById(id).lean()).pendingInviteIds).toHaveLength(2);
  });

  it("saves one Moment and sends no second mail when Share is pressed twice", async () => {
    const me = await person("mee");
    viewerId = me;
    const id = newId();
    const args = input(me, id, { inviteEmails: ["pal@example.com"] });
    await run(args);
    const again = await run(args);

    expect(await M.Moment.countDocuments()).toBe(1);
    expect(sendInviteEmail).toHaveBeenCalledTimes(1);
    expect(again).toMatchObject({ status: "shared" });
    expect((again as { inviteResults: Array<{ status: string }> }).inviteResults).toEqual([expect.objectContaining({ status: "sent" })]);
  });

  it("does not mail an address that has an account, but still saves the Moment", async () => {
    const me = await person("mee");
    await person("pal", "pal@example.com");
    viewerId = me;
    const id = newId();
    const result = await run(input(me, id, { inviteEmails: ["pal@example.com", "new@example.com"] }));
    const results = (result as { inviteResults: Array<{ status: string; email: string }> }).inviteResults;
    expect(results.map((r) => r.status)).toEqual(["exists", "sent"]);
    expect(sendInviteEmail).toHaveBeenCalledTimes(1);
    expect(await M.Moment.countDocuments({ _id: id })).toBe(1);
  });

  it("sends nothing and makes no invite when the Moment itself is refused", async () => {
    const me = await person("mee");
    viewerId = me;
    // No title, no caption, no photo: a Moment needs one of them.
    const result = await run(input(me, newId(), { title: "", inviteEmails: ["pal@example.com"] }));
    expect(result).toMatchObject({ status: "error" });
    expect(sendInviteEmail).not.toHaveBeenCalled();
    expect(await M.Invite.countDocuments()).toBe(0);
  });

  it("refuses more than 29 invitees in one Moment", async () => {
    const me = await person("mee");
    viewerId = me;
    const many = Array.from({ length: 30 }, (_, i) => `p${i}@example.com`);
    const result = await run(input(me, newId(), { inviteEmails: many }));
    expect(result).toMatchObject({ status: "error" });
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });
});
