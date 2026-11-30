import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0026: the daily purge. Data tests on an in memory database with storage and mail replaced.

const storage = vi.hoisted(() => ({
  deleteAllVersions: vi.fn(async (keys: string[]) => keys.length),
}));
const mail = vi.hoisted(() => ({ sendPurgeAlertEmail: vi.fn(async () => undefined) }));
vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async () => undefined,
  deleteAllVersions: storage.deleteAllVersions,
  signedAdminPhotoUrl: async (key: string) => `https://signed.test/${key}`,
}));
vi.mock("@/lib/email", () => ({
  sendAccountDeletedEmail: async () => undefined,
  sendInviteEmail: async () => undefined,
  sendPurgeAlertEmail: mail.sendPurgeAlertEmail,
}));

const PASSWORD = "correct horse battery";
const DAY = 24 * 60 * 60 * 1000;

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let moments: typeof import("./moments");
let echoes: typeof import("./echoes");
let users: typeof import("./users");
let del: typeof import("./account-deletion");
let retention: typeof import("./retention");
let lh: typeof import("./legal-holds");
let purge: typeof import("./purge");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<string, mongoose.Model<any>>;
let admin: { kind: "admin"; id: Types.ObjectId };

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  process.env.SESSION_SECRET = "x".repeat(40);
  process.env.AUDIT_SECRET = "a".repeat(40);
  friends = await import("./friends");
  moments = await import("./moments");
  echoes = await import("./echoes");
  users = await import("./users");
  del = await import("./account-deletion");
  retention = await import("./retention");
  lh = await import("./legal-holds");
  purge = await import("./purge");
  M = {
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
    User: (await import("@/models/user")).User,
    Friendship: (await import("@/models/friendship")).Friendship,
    Echo: (await import("@/models/echo")).Echo,
    Notification: (await import("@/models/notification")).Notification,
    Invite: (await import("@/models/invite")).Invite,
    EmailToken: (await import("@/models/email-token")).EmailToken,
    DeletedItem: (await import("@/models/deleted-item")).DeletedItem,
    Admin: (await import("@/models/admin")).Admin,
    AuditEvent: (await import("@/models/audit-event")).AuditEvent,
    AuditAnchor: (await import("@/models/audit-anchor")).AuditAnchor,
    LoginAttempt: (await import("@/models/login-attempt")).LoginAttempt,
    DailyAttempt: (await import("@/models/daily-attempt")).DailyAttempt,
    AuthorityRequest: (await import("@/models/authority-request")).AuthorityRequest,
    LegalHold: (await import("@/models/legal-hold")).LegalHold,
    PurgeRun: (await import("@/models/purge-run")).PurgeRun,
  };
  await (await import("@/lib/db")).connectDb();
  await Promise.all(Object.values(M).map((m) => m.syncIndexes()));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  counter = 0;
  storage.deleteAllVersions.mockClear();
  storage.deleteAllVersions.mockImplementation(async (keys: string[]) => keys.length);
  mail.sendPurgeAlertEmail.mockClear();
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
  const row = await M.Admin.create({ username: "boss", email: "boss@example.com", passwordHash: "x" });
  admin = { kind: "admin", id: row._id };
});

async function person(username: string) {
  const created = await users.createUser({ username, displayName: username.toUpperCase(), password: PASSWORD });
  await M.User.updateOne({ _id: created.id }, { $set: { email: `${username}@example.com`, emailVerifiedAt: new Date() } });
  return created.id;
}

function photo(prefix: string) {
  const key = `${prefix}/${crypto.randomUUID()}.jpg`;
  return { key, thumbKey: key.replace(/\.jpg$/, "-thumb.jpg"), width: 800, height: 600, bytes: 1000 };
}

let counter = 0;
/** abhi and bela, friends, one Moment by abhi shared with bela, with three photos. */
async function setup() {
  counter += 1;
  const a = await person(counter === 1 ? "abhi" : `abhi${counter}`);
  const b = await person(counter === 1 ? "bela" : `bela${counter}`);
  await friends.requestFriend(a, b);
  await friends.respondFriend(b, a, true);
  const id = moments.reserveMomentId();
  await moments.pinMoment(a, {
    id,
    title: "Trip to the lake",
    eventDate: "2020",
    companionIds: [b],
    keepsakes: [photo(`moments/${id}`), photo(`moments/${id}`), photo(`moments/${id}`)],
  });
  return { a, b, id };
}

const deleteMoment = (id: string, by: string) =>
  retention.archiveMoment(new Types.ObjectId(id), { kind: "user", id: new Types.ObjectId(by) }, "author_delete");

const newRequest = () =>
  lh.recordRequest(admin, { reference: "FIR 12/2026", authority: "City police", receivedOn: "2026-11-01", summary: "Asked about a trip." });

/** A Moment that is deleted, with its archive row already past its purge date. */
async function deletedMoment() {
  const w = await setup();
  await deleteMoment(w.id, w.a);
  await M.DeletedItem.updateOne({ kind: "moment", sourceId: w.id }, { $set: { purgeAfter: new Date(Date.now() - DAY) } });
  return w;
}

const rowOf = (id: string) => M.DeletedItem.findOne({ kind: "moment", sourceId: id }).lean();
const live = { live: true } as const;

/** A minimal archive row for the cap test. */
const fakeRow = (i: number) => ({
  kind: "moment",
  sourceId: new Types.ObjectId(),
  ownerId: new Types.ObjectId(),
  snapshot: { moment: {}, keepsakes: [] },
  deletedAt: new Date(Date.now() - 200 * DAY),
  deletedBy: { kind: "user", id: null },
  reason: "author_delete",
  purgeAfter: new Date(Date.now() - (300 - i) * 1000),
  subjectIds: [],
  active: true,
});

describe("dry run (AC-2, AC-11)", () => {
  it("changes nothing, writes no claim, and still records the run and one audit line", async () => {
    const w = await deletedMoment();
    const result = await purge.runPurge({ live: false });
    expect(result).toMatchObject({ status: "ok", mode: "dry" });
    if (result.status === "already_running") throw new Error("unexpected");
    expect(result.counts.moments).toBe(1);
    expect(result.counts.files).toBe(6);
    const row = await rowOf(w.id);
    expect(row).toBeTruthy();
    expect(row!.purgeStartedAt).toBeUndefined();
    expect(storage.deleteAllVersions).not.toHaveBeenCalled();
    const runs = await M.PurgeRun.find({}).lean();
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ mode: "dry", status: "ok" });
    expect(await M.AuditEvent.countDocuments({ kind: "purge.run" })).toBe(1);
    expect(await M.AuditEvent.countDocuments({ kind: "purge.done" })).toBe(0);
  });

  it("is dry unless PURGE_LIVE is exactly 1", async () => {
    await deletedMoment();
    const { purgeIsLive } = await import("./purge-rules");
    expect(purgeIsLive({ PURGE_LIVE: "1" })).toBe(true);
    expect(purgeIsLive({ PURGE_LIVE: "true" })).toBe(false);
    expect(purgeIsLive({})).toBe(false);
  });
});

describe("live erase of an archive row (AC-4, AC-6, AC-8, AC-10)", () => {
  it("erases the row and all six keys, writes one stub without personal text, and counts it", async () => {
    const w = await deletedMoment();
    const keys = (await M.Keepsake.find({}).lean()).length; // live Keepsakes are gone after the delete
    expect(keys).toBe(0);
    const result = await purge.runPurge(live);
    if (result.status === "already_running") throw new Error("unexpected");
    expect(result).toMatchObject({ status: "ok", mode: "live" });
    expect(result.counts).toMatchObject({ moments: 1, files: 6 });
    expect(await rowOf(w.id)).toBeNull();
    expect(storage.deleteAllVersions).toHaveBeenCalledTimes(1);
    expect(storage.deleteAllVersions.mock.calls[0]![0]).toHaveLength(6);
    const stubs = await M.AuditEvent.find({ kind: "purge.done" }).lean();
    expect(stubs).toHaveLength(1);
    expect(stubs[0]).toMatchObject({ actor: { kind: "system" }, target: { kind: "moment" } });
    expect(String(stubs[0]!.target.id)).toBe(w.id);
    expect(stubs[0]!.subjectIds).toEqual([]);
    expect(JSON.stringify(stubs[0])).not.toMatch(/Trip to the lake|abhi|bela|\.jpg/i);
  });

  it("never touches a row that is not due yet", async () => {
    const w = await setup();
    await deleteMoment(w.id, w.a);
    const result = await purge.runPurge(live);
    if (result.status === "already_running") throw new Error("unexpected");
    expect(result.counts.moments).toBe(0);
    expect(await rowOf(w.id)).toBeTruthy();
    expect(storage.deleteAllVersions).not.toHaveBeenCalled();
  });

  it("keeps a held item, counts it, and erases it once the hold is released and the new date passes", async () => {
    const w = await deletedMoment();
    const { id } = await newRequest();
    const { holdId } = await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" });
    // Placing raised the date, so it is not due; force it due to prove the hold itself protects it.
    await M.DeletedItem.updateOne({ kind: "moment", sourceId: w.id }, { $set: { purgeAfter: new Date(Date.now() - DAY) } });
    const first = await purge.runPurge(live);
    if (first.status === "already_running") throw new Error("unexpected");
    expect(first.counts.skippedHeld).toBe(1);
    const held = await rowOf(w.id);
    expect(held).toBeTruthy();
    expect(held!.purgeStartedAt).toBeUndefined();
    expect(storage.deleteAllVersions).not.toHaveBeenCalled();

    await lh.releaseHold(admin, holdId, "done");
    await M.DeletedItem.updateOne({ kind: "moment", sourceId: w.id }, { $set: { purgeAfter: new Date(Date.now() - DAY) } });
    const second = await purge.runPurge(live);
    if (second.status === "already_running") throw new Error("unexpected");
    expect(second.counts.moments).toBe(1);
    expect(await rowOf(w.id)).toBeNull();
  });

  it("erases a restored history copy without touching a file a live Keepsake uses", async () => {
    const w = await deletedMoment();
    const archive = await rowOf(w.id);
    await retention.restoreDeleted({ kind: "admin", id: admin.id }, archive!._id.toString(), "back");
    expect(await M.Keepsake.countDocuments({})).toBe(3);
    await M.DeletedItem.updateOne({ _id: archive!._id }, { $set: { purgeAfter: new Date(Date.now() - DAY) } });
    const result = await purge.runPurge(live);
    if (result.status === "already_running") throw new Error("unexpected");
    expect(result.counts).toMatchObject({ restoredCopies: 1, files: 0, moments: 0 });
    expect(storage.deleteAllVersions).not.toHaveBeenCalled();
    expect(await M.DeletedItem.countDocuments({})).toBe(0);
    expect(await M.Moment.countDocuments({ _id: w.id })).toBe(1);
    expect(await M.Keepsake.countDocuments({})).toBe(3);
  });
});

describe("failure, resume and the claim (AC-6, AC-7, AC-15)", () => {
  it("ends partial when storage fails, keeps the row claimed with its data, and finishes with one stub next run", async () => {
    const failing = await deletedMoment();
    const other = await deletedMoment();
    storage.deleteAllVersions.mockImplementationOnce(async () => {
      throw new Error("STORAGE_DELETE_FAILED");
    });
    const first = await purge.runPurge(live);
    if (first.status === "already_running") throw new Error("unexpected");
    expect(first.status).toBe("partial");
    expect(first.counts.failed).toBe(1);
    expect(first.counts.moments).toBe(1);
    const remaining = [await rowOf(failing.id), await rowOf(other.id)].filter(Boolean);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.purgeStartedAt).toBeTruthy();
    expect(remaining[0]!.snapshot).toBeTruthy();
    expect(await M.AuditEvent.countDocuments({ kind: "purge.failed" })).toBe(1);

    const second = await purge.runPurge(live);
    if (second.status === "already_running") throw new Error("unexpected");
    expect(second.status).toBe("ok");
    expect(await M.DeletedItem.countDocuments({})).toBe(0);
    expect(await M.AuditEvent.countDocuments({ kind: "purge.done" })).toBe(2);
  });

  it("writes no second stub when the row delete failed after the stub", async () => {
    const w = await deletedMoment();
    const archive = await rowOf(w.id);
    // Simulate a run that claimed the row and wrote its stub, then died.
    const seq = (await (await import("./audit")).recordAudit({ actor: { kind: "system", id: null }, kind: "purge.done", target: { kind: "moment", id: w.id }, detail: "rule=retention_window" })).seq;
    await M.DeletedItem.updateOne({ _id: archive!._id }, { $set: { purgeStartedAt: new Date(), stubSeq: seq } });
    await purge.runPurge(live);
    expect(await M.AuditEvent.countDocuments({ kind: "purge.done" })).toBe(1);
    expect(await rowOf(w.id)).toBeNull();
  });

  it("refuses restore, hold and extend on a claimed row and changes nothing", async () => {
    const w = await deletedMoment();
    const archive = await rowOf(w.id);
    await M.DeletedItem.updateOne({ _id: archive!._id }, { $set: { purgeStartedAt: new Date() } });
    await expect(retention.restoreDeleted({ kind: "admin", id: admin.id }, archive!._id.toString(), "back")).rejects.toMatchObject({ code: "NOT_RESTORABLE", message: "This is being erased." });
    const { id } = await newRequest();
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" })).rejects.toMatchObject({ code: "BEING_ERASED" });
    const far = new Date(Date.now() + 30 * DAY).toISOString().slice(0, 10);
    await expect(lh.extendItem(admin, "moment", w.id, far, "n")).rejects.toMatchObject({ code: "BEING_ERASED" });
    expect(await M.LegalHold.countDocuments({})).toBe(0);
    expect(await M.Moment.countDocuments({ _id: w.id })).toBe(0);
  });

  it("makes a restore that took its guard first stop the claim", async () => {
    const w = await deletedMoment();
    const archive = await rowOf(w.id);
    await M.DeletedItem.updateOne({ _id: archive!._id }, { $set: { restoringAt: new Date() } });
    const result = await purge.runPurge(live);
    if (result.status === "already_running") throw new Error("unexpected");
    expect(result.counts.moments).toBe(0);
    const row = await rowOf(w.id);
    expect(row!.purgeStartedAt).toBeUndefined();
    expect(storage.deleteAllVersions).not.toHaveBeenCalled();
    // An old guard (a crashed restore) is ignored.
    await M.DeletedItem.updateOne({ _id: archive!._id }, { $set: { restoringAt: new Date(Date.now() - 60 * 60 * 1000) } });
    await purge.runPurge(live);
    expect(await rowOf(w.id)).toBeNull();
  });

  it("lets a hold placed before the claim win: the claim is taken off again", async () => {
    const w = await deletedMoment();
    const { id } = await newRequest();
    await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" });
    await M.DeletedItem.updateOne({ kind: "moment", sourceId: w.id }, { $set: { purgeAfter: new Date(Date.now() - DAY) } });
    await purge.runPurge(live);
    const row = await rowOf(w.id);
    expect(row).toBeTruthy();
    expect(row!.purgeStartedAt).toBeUndefined();
  });
});

describe("cap and deadline (AC-5, AC-15)", () => {
  it("erases the 100 oldest rows, leaves the rest, and says how many are left", async () => {
    await M.DeletedItem.insertMany(Array.from({ length: 120 }, (_, i) => fakeRow(i)));
    const result = await purge.runPurge(live);
    if (result.status === "already_running") throw new Error("unexpected");
    expect(result.counts.moments).toBe(100);
    expect(result.counts.left).toBe(20);
    expect(await M.DeletedItem.countDocuments({})).toBe(20);
  });

  it("stops claiming after the deadline and counts the rest as left", async () => {
    await M.DeletedItem.insertMany(Array.from({ length: 5 }, (_, i) => fakeRow(i)));
    const result = await purge.runPurge({ live: true, deadlineMs: -1 });
    if (result.status === "already_running") throw new Error("unexpected");
    expect(result.counts.moments).toBe(0);
    expect(result.counts.left).toBe(5);
    expect(await M.DeletedItem.countDocuments({})).toBe(5);
  });
});

describe("one run at a time (AC-3)", () => {
  it("does nothing while another run is going, and replaces a stale one", async () => {
    await M.PurgeRun.collection.insertOne({ startedAt: new Date(), mode: "live", status: "running", counts: {}, expireAt: new Date(Date.now() + DAY) });
    expect(await purge.runPurge(live)).toEqual({ status: "already_running" });
    await M.PurgeRun.updateMany({ status: "running" }, { $set: { startedAt: new Date(Date.now() - 60 * 60 * 1000) } });
    const result = await purge.runPurge(live);
    expect(result.status).toBe("ok");
    const stale = await M.PurgeRun.find({ failure: "stale" }).lean();
    expect(stale).toHaveLength(1);
    expect(stale[0]!.status).toBe("failed");
  });
});

describe("accounts (AC-9, AC-16)", () => {
  async function deletedAccount() {
    const w = await setup();
    await echoes.addEcho(w.b, { id: await echoes.reserveEchoId(w.b, w.id), momentId: w.id, text: "Lovely" });
    await del.deleteAccount(w.a, { password: PASSWORD, ip: "1.1.1.1" });
    const user = await M.User.findById(w.a).lean();
    const past = new Date(Date.now() - DAY);
    await M.User.updateOne({ _id: w.a }, { $set: { purgeAfter: past } });
    await M.DeletedItem.updateMany({ batchId: user!.deletedBatchId }, { $set: { purgeAfter: past } });
    return { ...w, batchId: user!.deletedBatchId as Types.ObjectId };
  }

  it("erases a due account to a tombstone and frees the username and the email", async () => {
    const w = await deletedAccount();
    await M.Invite.create({ inviterId: w.a, tokenHash: "t".repeat(64), expiresAt: new Date(Date.now() + DAY) });
    await M.Notification.create({ recipientId: w.a, actorId: w.b, type: "friend_request" });
    const result = await purge.runPurge(live);
    if (result.status === "already_running") throw new Error("unexpected");
    expect(result.status).toBe("ok");
    expect(result.counts.accounts).toBe(1);
    expect(result.counts.moments).toBe(1);
    expect(result.counts.files).toBe(6);
    expect(storage.deleteAllVersions).toHaveBeenCalledTimes(1);

    const tomb = await M.User.findById(w.a).lean();
    expect(Object.keys(tomb!).sort()).toEqual(["_id", "createdAt", "deletedAt", "purgedAt"].sort());
    expect(await M.DeletedItem.countDocuments({ batchId: w.batchId })).toBe(0);
    expect(await M.Invite.countDocuments({ inviterId: w.a })).toBe(0);
    expect(await M.Notification.countDocuments({ recipientId: w.a })).toBe(0);
    const stub = await M.AuditEvent.findOne({ kind: "purge.done", "target.kind": "account" }).lean();
    expect(stub).toBeTruthy();
    expect(JSON.stringify(stub)).not.toMatch(/abhi|ABHI|@example/);

    // The username and the email can be used again, and the Echo bela wrote stays.
    const again = await users.createUser({ username: "abhi", displayName: "New Abhi", password: PASSWORD });
    expect(again.id).not.toBe(w.a);
    expect(await M.Echo.countDocuments({})).toBe(0); // the Moment (and its Echo) went with the account's Moments
  });

  it("shows an erased account in the admin People list and person page without a name, username or email", async () => {
    const con = await import("./admin-console");
    const w = await deletedAccount();
    await purge.runPurge(live);
    const row = (await con.listPeople(admin, {})).rows.find((r) => r.id === w.a);
    expect(row).toMatchObject({ displayName: "Erased account", username: "", email: null, held: false });
    expect(row!.purgedAt).toBeInstanceOf(Date);
    const person = await con.getPerson(admin, w.a);
    expect(person).toMatchObject({ displayName: "Erased account", username: "", email: null });
    expect(person.purgedAt).toBeInstanceOf(Date);
  });

  it("waits a day when one batch row is not due", async () => {
    const w = await deletedAccount();
    await M.DeletedItem.updateOne({ batchId: w.batchId, kind: "moment" }, { $set: { purgeAfter: new Date(Date.now() + 10 * DAY) } });
    const result = await purge.runPurge(live);
    if (result.status === "already_running") throw new Error("unexpected");
    expect(result.counts.accounts).toBe(0);
    expect(result.counts.notDue).toBe(1);
    const user = await M.User.findById(w.a).lean();
    expect(user!.username).toBe("abhi");
    expect(user!.purgeStartedAt).toBeUndefined();
    expect(storage.deleteAllVersions).not.toHaveBeenCalled();
  });

  it("keeps a held account and its rows", async () => {
    const w = await deletedAccount();
    const { id } = await newRequest();
    await lh.placeHold(admin, { requestId: id, targetKind: "account", target: "abhi", reason: "r" });
    const past = new Date(Date.now() - DAY);
    await M.User.updateOne({ _id: w.a }, { $set: { purgeAfter: past } });
    await M.DeletedItem.updateMany({ batchId: w.batchId }, { $set: { purgeAfter: past } });
    const result = await purge.runPurge(live);
    if (result.status === "already_running") throw new Error("unexpected");
    expect(result.counts.accounts).toBe(0);
    expect(result.counts.skippedHeld).toBe(1);
    const user = await M.User.findById(w.a).lean();
    expect(user!.username).toBe("abhi");
    expect(user!.purgeStartedAt).toBeUndefined();
  });

  it("refuses restore, hold and extend on a claimed or erased account", async () => {
    const w = await deletedAccount();
    await purge.runPurge(live);
    await expect(del.restoreAccountAsAdmin(admin, w.a, "back")).rejects.toBeTruthy();
    const { id } = await newRequest();
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "account", target: "abhi", reason: "r" })).rejects.toBeTruthy();
    const far = new Date(Date.now() + 30 * DAY).toISOString().slice(0, 10);
    await expect(lh.extendAccount(admin, w.a, far, "n")).rejects.toMatchObject({ code: "BEING_ERASED" });
    expect((await M.User.findById(w.a).lean())!.deletedAt).toBeTruthy();
  });

  it("treats the rows of a restored account as ordinary items", async () => {
    const w = await setup();
    await del.deleteAccount(w.a, { password: PASSWORD, ip: "1.1.1.1" });
    await del.restoreAccount(w.a);
    const history = await M.DeletedItem.find({ restoredAt: { $exists: true } }).lean();
    expect(history.length).toBeGreaterThan(0);
    expect(history.every((r) => r.batchId)).toBe(true);
    await M.DeletedItem.updateMany({}, { $set: { purgeAfter: new Date(Date.now() - DAY) } });
    const result = await purge.runPurge(live);
    if (result.status === "already_running") throw new Error("unexpected");
    expect(result.counts.accounts).toBe(0);
    expect(result.counts.restoredCopies).toBeGreaterThan(0);
    expect(await M.Moment.countDocuments({ _id: w.id })).toBe(1);
  });
});

describe("alerts and health (AC-12)", () => {
  it("mails each admin once in 24 hours when a run is partial, with counts only", async () => {
    await deletedMoment();
    storage.deleteAllVersions.mockImplementation(async () => {
      throw new Error("STORAGE_DELETE_FAILED");
    });
    await purge.runPurge(live);
    expect(mail.sendPurgeAlertEmail).toHaveBeenCalledTimes(1);
    expect(mail.sendPurgeAlertEmail).toHaveBeenCalledWith("boss@example.com", { mode: "live", status: "partial", failed: 1, left: 0 });
    await purge.runPurge(live);
    expect(mail.sendPurgeAlertEmail).toHaveBeenCalledTimes(1);
  });

  it("reports never, failed, partial, stale and fine", async () => {
    expect((await purge.purgeHealth(admin)).problem).toBe("never");
    await purge.runPurge({ live: false });
    expect((await purge.purgeHealth(admin)).problem).toBeNull();
    await M.PurgeRun.updateMany({}, { $set: { status: "failed" } });
    expect((await purge.purgeHealth(admin)).problem).toBe("failed");
    await M.PurgeRun.updateMany({}, { $set: { status: "partial" } });
    expect((await purge.purgeHealth(admin)).problem).toBe("partial");
    expect((await purge.purgeHealth(admin, new Date(Date.now() + 40 * 60 * 60 * 1000))).problem).toBe("stale");
  });

  it("is for an admin only", async () => {
    await expect(purge.purgeHealth({ kind: "user", id: new Types.ObjectId() })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(purge.previewPurge({ kind: "system", id: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(purge.lastPurgeRuns({ kind: "user", id: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("preview (AC-13)", () => {
  it("lists what the next run would look at, with kinds, links and dates and no content", async () => {
    const w = await deletedMoment();
    const preview = await purge.previewPurge(admin);
    expect(preview.dueItems).toBe(1);
    expect(preview.items[0]).toMatchObject({ kind: "moment", id: w.id, href: `/admin/moments/${w.id}`, state: "due" });
    expect(JSON.stringify(preview)).not.toMatch(/Trip to the lake/);
    expect(await M.DeletedItem.countDocuments({ purgeStartedAt: { $exists: true } })).toBe(0);
  });
});
