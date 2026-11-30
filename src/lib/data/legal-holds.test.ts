import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0025: authority requests, legal holds, the restore guards, extend. Data tests on an in memory database.

vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async () => undefined,
  signedAdminPhotoUrl: async (key: string) => `https://signed.test/${key}`,
}));
vi.mock("@/lib/email", () => ({
  sendAccountDeletedEmail: async () => undefined,
  sendInviteEmail: async () => undefined,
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
  M = {
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
    User: (await import("@/models/user")).User,
    Friendship: (await import("@/models/friendship")).Friendship,
    Echo: (await import("@/models/echo")).Echo,
    Notification: (await import("@/models/notification")).Notification,
    Invite: (await import("@/models/invite")).Invite,
    DeletedItem: (await import("@/models/deleted-item")).DeletedItem,
    Admin: (await import("@/models/admin")).Admin,
    AuditEvent: (await import("@/models/audit-event")).AuditEvent,
    AuditAnchor: (await import("@/models/audit-anchor")).AuditAnchor,
    LoginAttempt: (await import("@/models/login-attempt")).LoginAttempt,
    DailyAttempt: (await import("@/models/daily-attempt")).DailyAttempt,
    AuthorityRequest: (await import("@/models/authority-request")).AuthorityRequest,
    LegalHold: (await import("@/models/legal-hold")).LegalHold,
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

/** abhi and bela, friends, one Moment by abhi shared with bela. */
let counter = 0;
async function setup() {
  counter += 1;
  const a = await person(counter === 1 ? "abhi" : `abhi${counter}`);
  const b = await person(counter === 1 ? "bela" : `bela${counter}`);
  await friends.requestFriend(a, b);
  await friends.respondFriend(b, a, true);
  const id = moments.reserveMomentId();
  await moments.pinMoment(a, { id, title: "Trip", eventDate: "2020", companionIds: [b], keepsakes: [photo(`moments/${id}`)] });
  return { a, b, id };
}

async function addEcho(viewer: string, momentId: string, text = "Lovely") {
  return echoes.addEcho(viewer, { id: await echoes.reserveEchoId(viewer, momentId), momentId, text });
}

const deleteMoment = (id: string, by: string) =>
  retention.archiveMoment(new Types.ObjectId(id), { kind: "user", id: new Types.ObjectId(by) }, "author_delete");

const newRequest = (extra: Record<string, unknown> = {}) =>
  lh.recordRequest(admin, { reference: "FIR 12/2026", authority: "City police", receivedOn: "2026-11-01", summary: "Asked about a trip.", ...extra });

const lines = (kind: string) => M.AuditEvent.find({ kind }).lean();
const archiveOf = (kind: string, id: string) => M.DeletedItem.findOne({ kind, sourceId: id, active: true }).lean();

/** A Moment that is deleted, with its archive row already past its purge date. */
async function deletedMoment() {
  const w = await setup();
  await deleteMoment(w.id, w.a);
  await M.DeletedItem.updateOne({ kind: "moment", sourceId: w.id }, { $set: { purgeAfter: new Date(Date.now() - DAY) } });
  return w;
}

describe("requests (AC-1, AC-2, AC-9, AC-13)", () => {
  it("records a request with one audit line that holds no typed text", async () => {
    const { id } = await newRequest();
    const row = await M.AuthorityRequest.findById(id).lean();
    expect(row).toMatchObject({ reference: "FIR 12/2026", status: "open" });
    const [line] = await lines("request.recorded");
    expect(line.target).toMatchObject({ kind: "request" });
    expect(JSON.stringify(line)).not.toContain("police");
    expect(JSON.stringify(line)).not.toContain("FIR");
  });

  it("refuses bad input and a future day", async () => {
    for (const bad of [{ reference: "" }, { authority: "x".repeat(201) }, { summary: "x".repeat(1001) }, { receivedOn: "2026-13-40" }, { receivedOn: "2999-01-01" }]) {
      await expect(newRequest(bad)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    }
    expect(await M.AuthorityRequest.countDocuments()).toBe(0);
  });

  it("adds notes up to 50 and never logs their text", async () => {
    const { id } = await newRequest();
    for (let i = 0; i < 50; i += 1) await lh.addRequestNote(admin, id, `note ${i} secret`);
    await expect(lh.addRequestNote(admin, id, "one too many")).rejects.toMatchObject({ code: "LIMIT_REACHED" });
    expect((await M.AuthorityRequest.findById(id).lean())?.notes).toHaveLength(50);
    expect(JSON.stringify(await lines("request.noted"))).not.toContain("secret");
    await expect(lh.addRequestNote(admin, id, "")).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(lh.addRequestNote(admin, "nope", "x")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("closes only when no hold is active, needs a note, and cannot be reopened", async () => {
    const w = await deletedMoment();
    const { id } = await newRequest();
    const { holdId } = await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "asked" });
    await expect(lh.closeRequest(admin, id, "done")).rejects.toMatchObject({ code: "HOLDS_ACTIVE" });
    await lh.releaseHold(admin, holdId, "no longer needed");
    await expect(lh.closeRequest(admin, id, "")).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await lh.closeRequest(admin, id, "All released");
    await expect(lh.closeRequest(admin, id, "again")).rejects.toMatchObject({ code: "ALREADY_DONE" });
    const row = await M.AuthorityRequest.findById(id).lean();
    expect(row?.status).toBe("closed");
    // a closed request takes notes but no new hold
    await lh.addRequestNote(admin, id, "late note");
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "again" })).rejects.toMatchObject({ code: "ALREADY_DONE" });
  });

  it("lists with a filter, a search and a cursor, and gives a notice for a bad cursor", async () => {
    for (let i = 0; i < 27; i += 1) await newRequest({ reference: `REF-${i}`, authority: i === 3 ? "High Court" : "Police" });
    const first = await lh.listRequests(admin, {});
    expect(first.rows).toHaveLength(25);
    expect(first.next).not.toBeNull();
    const second = await lh.listRequests(admin, { after: first.next! });
    expect(second.rows).toHaveLength(2);
    expect((await lh.listRequests(admin, { q: "high court" })).rows).toHaveLength(1);
    expect((await lh.listRequests(admin, { status: "closed" })).rows).toHaveLength(0);
    expect((await lh.listRequests(admin, { after: "garbage" })).notice).toBeTruthy();
  });

  it("refuses a person and the system on every function (AC-14)", async () => {
    for (const actor of [{ kind: "user" as const, id: new Types.ObjectId() }, { kind: "system" as const, id: null }]) {
      await expect(lh.recordRequest(actor, {} as never)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(lh.listRequests(actor, {})).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(lh.getRequest(actor, new Types.ObjectId().toString())).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(lh.placeHold(actor, {} as never)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(lh.releaseHold(actor, "x", "y")).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });

  it("stops when the audit line cannot be written (AC-13)", async () => {
    const spy = vi.spyOn(M.AuditEvent, "create").mockRejectedValue(Object.assign(new Error("x"), { code: 1 }));
    await expect(newRequest()).rejects.toMatchObject({ code: "AUDIT_FAILED" });
    spy.mockRestore();
    expect(await M.AuthorityRequest.countDocuments()).toBe(0);
  });
});

describe("holds on a Moment or Echo (AC-3, AC-5, AC-6)", () => {
  it("holds a deleted Moment, raises its date, and releases with a 30 day grace", async () => {
    const w = await deletedMoment();
    const { id } = await newRequest();
    const { holdId } = await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "court asked" });

    const [line] = await lines("hold.placed");
    expect(line.reason).toBe("court asked");
    expect(line.detail).toContain(`request=${id}`);
    let row = await archiveOf("moment", w.id);
    expect(row!.purgeAfter.getTime()).toBeGreaterThanOrEqual(Date.now() + 29 * DAY);
    expect(row!.extensions?.at(-1)?.note).toBe("Hold placed");
    expect(await lh.isHeld({ kind: "moment", sourceId: w.id })).toBe(true);

    await M.DeletedItem.updateOne({ kind: "moment", sourceId: w.id }, { $set: { purgeAfter: new Date(Date.now() + 2 * DAY) } });
    await lh.releaseHold(admin, holdId, "not needed");
    expect(await lh.isHeld({ kind: "moment", sourceId: w.id })).toBe(false);
    row = await archiveOf("moment", w.id);
    expect(row!.purgeAfter.getTime()).toBeGreaterThanOrEqual(Date.now() + 29 * DAY);
    expect(row!.extensions?.at(-1)?.note).toBe("Hold released");
    const hold = await M.LegalHold.findById(holdId).lean();
    expect(hold).toMatchObject({ releaseReason: "not needed" });
    expect(hold!.active).toBeUndefined();
  });

  it("never moves a date earlier on release", async () => {
    const w = await deletedMoment();
    const { id } = await newRequest();
    const { holdId } = await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" });
    const far = new Date(Date.now() + 400 * DAY);
    await M.DeletedItem.updateOne({ kind: "moment", sourceId: w.id }, { $set: { purgeAfter: far } });
    await lh.releaseHold(admin, holdId, "r");
    expect((await archiveOf("moment", w.id))!.purgeAfter.getTime()).toBe(far.getTime());
  });

  it("is held while any of two requests holds it, and a purge condition matches nothing", async () => {
    const w = await deletedMoment();
    const r1 = await newRequest();
    const r2 = await newRequest({ reference: "Second" });
    const h1 = await lh.placeHold(admin, { requestId: r1.id, targetKind: "moment", target: w.id, reason: "one" });
    const h2 = await lh.placeHold(admin, { requestId: r2.id, targetKind: "moment", target: w.id, reason: "two" });
    // The purge race: the date was past, placing raised it, so `purgeAfter <= now` matches nothing.
    expect(await M.DeletedItem.countDocuments({ kind: "moment", sourceId: w.id, purgeAfter: { $lte: new Date() } })).toBe(0);
    await lh.releaseHold(admin, h1.holdId, "x");
    expect(await lh.isHeld({ kind: "moment", sourceId: w.id })).toBe(true);
    await lh.releaseHold(admin, h2.holdId, "x");
    expect(await lh.isHeld({ kind: "moment", sourceId: w.id })).toBe(false);
  });

  it("reports a separately deleted Echo held with its Moment, and many rows at once", async () => {
    const w = await setup();
    const echoId = (await addEcho(w.b, w.id)).id;
    await retention.archiveEcho(new Types.ObjectId(echoId), { kind: "user", id: new Types.ObjectId(w.b) }, "author_delete");
    await deleteMoment(w.id, w.a);
    const { id } = await newRequest();
    await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" });
    const echoRow = await archiveOf("echo", echoId);
    expect(await lh.isHeld({ kind: "echo", sourceId: echoId, momentId: w.id })).toBe(true);
    const out = await lh.heldTargets([
      { kind: "echo", sourceId: echoId, momentId: echoRow!.momentId!.toString() },
      { kind: "echo", sourceId: new Types.ObjectId() },
      { kind: "user", id: new Types.ObjectId() },
    ]);
    expect(out).toEqual([true, false, false]);
  });

  it("refuses double place, a missing target, a live Moment, the 101st hold and a bad id", async () => {
    const w = await deletedMoment();
    const { id } = await newRequest();
    await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" });
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" })).rejects.toMatchObject({ code: "ALREADY_DONE" });
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "moment", target: new Types.ObjectId().toString(), reason: "r" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "moment", target: "nope", reason: "r" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(await M.LegalHold.countDocuments({ requestId: id })).toBe(1);

    // the cap counts released holds too
    await M.LegalHold.insertMany(
      Array.from({ length: 99 }, () => ({ requestId: id, targetKind: "echo", targetId: new Types.ObjectId(), reason: "r", placedAt: new Date(), placedBy: admin.id })),
    );
    const other = await deletedMoment();
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "moment", target: other.id, reason: "r" })).rejects.toMatchObject({ code: "LIMIT_REACHED" });
  });

  it("a double release changes nothing", async () => {
    const w = await deletedMoment();
    const { id } = await newRequest();
    const { holdId } = await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" });
    await lh.releaseHold(admin, holdId, "x");
    const before = await M.AuditEvent.countDocuments();
    await expect(lh.releaseHold(admin, holdId, "x")).rejects.toMatchObject({ code: "ALREADY_DONE" });
    expect(await M.AuditEvent.countDocuments()).toBe(before);
    await expect(lh.releaseHold(admin, holdId, "")).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("stops placing and releasing when the audit line fails (AC-13)", async () => {
    const w = await deletedMoment();
    const { id } = await newRequest();
    const spy = vi.spyOn(M.AuditEvent, "create").mockRejectedValue(Object.assign(new Error("x"), { code: 1 }));
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" })).rejects.toMatchObject({ code: "AUDIT_FAILED" });
    spy.mockRestore();
    expect(await M.LegalHold.countDocuments()).toBe(0);
    const { holdId } = await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" });
    const spy2 = vi.spyOn(M.AuditEvent, "create").mockRejectedValue(Object.assign(new Error("x"), { code: 1 }));
    await expect(lh.releaseHold(admin, holdId, "x")).rejects.toMatchObject({ code: "AUDIT_FAILED" });
    spy2.mockRestore();
    expect((await M.LegalHold.findById(holdId).lean())!.active).toBe(true);
  });
});

describe("restore guards (AC-7)", () => {
  it("refuses to restore a held Moment, changing nothing, and allows it after release", async () => {
    const w = await deletedMoment();
    const { id } = await newRequest();
    const { holdId } = await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" });
    const row = await archiveOf("moment", w.id);
    const linesBefore = await M.AuditEvent.countDocuments();
    await expect(retention.restoreDeleted(admin, row!._id.toString(), "back")).rejects.toMatchObject({ code: "NOT_RESTORABLE", message: "Under legal hold. Release it first." });
    expect(await M.AuditEvent.countDocuments()).toBe(linesBefore);
    expect(await M.Moment.countDocuments({ _id: w.id })).toBe(0);
    expect((await archiveOf("moment", w.id))!.restoredAt).toBeUndefined();
    await lh.releaseHold(admin, holdId, "x");
    await retention.restoreDeleted(admin, row!._id.toString(), "back");
    expect(await M.Moment.countDocuments({ _id: w.id })).toBe(1);
  });

  it("rolls a restore back when a hold appears just before it commits", async () => {
    const w = await deletedMoment();
    const row = await archiveOf("moment", w.id);
    const { id } = await newRequest();
    // The hold lands after the restore's first check, while its rows are being inserted (the Keepsake insert is last).
    const original = M.Keepsake.collection.insertOne.bind(M.Keepsake.collection);
    const insert = vi.spyOn(M.Keepsake.collection, "insertOne").mockImplementationOnce(async (doc) => {
      await M.LegalHold.create({ requestId: id, targetKind: "moment", targetId: w.id, archiveId: row!._id, reason: "r", placedAt: new Date(), placedBy: admin.id, active: true });
      return original(doc);
    });
    await expect(retention.restoreDeleted(admin, row!._id.toString(), "back")).rejects.toMatchObject({ code: "NOT_RESTORABLE" });
    insert.mockRestore();
    expect(await M.Moment.countDocuments({ _id: w.id })).toBe(0);
    expect((await archiveOf("moment", w.id))!.active).toBe(true);
  });

  it("holds a deleted account, covers its batch, and looks like an expired window to the person", async () => {
    const w = await setup();
    await del.deleteAccount(w.a, { password: PASSWORD, ip: "1.1.1.1" });
    // Make every date of this deletion already past, so placing the hold has to raise them.
    const past = new Date(Date.now() - DAY);
    await M.User.updateOne({ _id: w.a }, { $set: { purgeAfter: past } });
    const user = await M.User.findById(w.a).lean();
    expect(user!.deletedBatchId).toBeTruthy();
    await M.DeletedItem.updateMany({ batchId: user!.deletedBatchId }, { $set: { purgeAfter: past } });
    const { id } = await newRequest();
    const { holdId } = await lh.placeHold(admin, { requestId: id, targetKind: "account", target: "ABHI", reason: "r" });

    // one hold covers the User row and every batch row
    expect(await lh.isHeld({ kind: "user", id: w.a })).toBe(true);
    const batchRows = await M.DeletedItem.find({ batchId: user!.deletedBatchId, active: true }).lean();
    expect(batchRows.length).toBeGreaterThan(0);
    for (const r of batchRows) {
      expect(await lh.isHeld({ kind: r.kind, sourceId: r.sourceId, batchId: r.batchId })).toBe(true);
      expect(r.purgeAfter.getTime()).toBeGreaterThanOrEqual(Date.now() + 29 * DAY);
    }
    const heldUser = await M.User.findById(w.a).lean();
    expect(heldUser!.purgeExtensions?.at(-1)?.note).toBe("Hold placed");

    // admin cannot restore, and no audit line is written
    const before = await M.AuditEvent.countDocuments();
    await expect(del.restoreAccountAsAdmin(admin, w.a, "back")).rejects.toMatchObject({ code: "NOT_RESTORABLE" });
    expect(await M.AuditEvent.countDocuments()).toBe(before);

    // the person: sign in offers no Restore, the restore itself says TOKEN_EXPIRED, and nothing changes
    await expect(users.verifyLogin({ identifier: "abhi", password: PASSWORD, ip: "2.2.2.2" })).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    await expect(del.restoreAccount(w.a)).rejects.toMatchObject({ code: "TOKEN_EXPIRED" });
    expect((await M.User.findById(w.a).lean())!.deletedAt).toBeTruthy();

    // after the release the person can restore again
    await lh.releaseHold(admin, holdId, "x");
    const login = await users.verifyLogin({ identifier: "abhi", password: PASSWORD, ip: "3.3.3.3" });
    expect(login).toMatchObject({ deletedRestorable: true });
    await del.restoreAccount(w.a);
    expect((await M.User.findById(w.a).lean())!.deletedAt).toBeUndefined();
  });

  it("refuses to hold a live person, an unknown name, or a Moment that is not deleted", async () => {
    const w = await setup();
    const { id } = await newRequest();
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "account", target: "abhi", reason: "r" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "account", target: "ghost", reason: "r" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("extend (AC-8)", () => {
  it("moves a Moment's date with a note, refuses bad days and an earlier date", async () => {
    const w = await deletedMoment();
    const target = new Date(Date.now() + 400 * DAY).toISOString().slice(0, 10);
    await lh.extendItem(admin, "moment", w.id, target, "keep for the court");
    expect((await archiveOf("moment", w.id))!.purgeAfter.toISOString().slice(0, 10)).toBe(target);
    expect(await lines("retention.extended")).toHaveLength(1);
    const earlier = new Date(Date.now() + 100 * DAY).toISOString().slice(0, 10);
    await expect(lh.extendItem(admin, "moment", w.id, earlier, "n")).rejects.toMatchObject({ code: "INVALID_DATE" });
    const tooFar = new Date(Date.now() + 6 * 366 * DAY).toISOString().slice(0, 10);
    await expect(lh.extendItem(admin, "moment", w.id, tooFar, "n")).rejects.toMatchObject({ code: "INVALID_DATE" });
    await expect(lh.extendItem(admin, "moment", w.id, "yesterday", "n")).rejects.toMatchObject({ code: "INVALID_DATE" });
    await expect(lh.extendItem(admin, "moment", w.id, target, "")).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("moves the account and every active row of its deletion with one line", async () => {
    const w = await setup();
    await del.deleteAccount(w.a, { password: PASSWORD, ip: "1.1.1.1" });
    const target = new Date(Date.now() + 500 * DAY).toISOString().slice(0, 10);
    const { moved } = await lh.extendAccount(admin, w.a, target, "keep");
    const user = await M.User.findById(w.a).lean();
    expect(user!.purgeAfter!.toISOString().slice(0, 10)).toBe(target);
    expect(user!.purgeExtensions).toHaveLength(1);
    const rows = await M.DeletedItem.find({ batchId: user!.deletedBatchId, active: true }).lean();
    expect(moved).toBe(rows.length + 1);
    for (const r of rows) expect(r.purgeAfter.toISOString().slice(0, 10)).toBe(target);
    expect(await lines("retention.extended")).toHaveLength(1);
    await expect(lh.extendAccount(admin, w.a, target, "again")).rejects.toMatchObject({ code: "INVALID_DATE" });
  });
});

describe("exports (AC-10 to AC-12)", () => {
  let ex: typeof import("./hold-export");
  beforeAll(async () => {
    ex = await import("./hold-export");
  });
  const sha = async (text: string) => (await import("node:crypto")).createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");

  it("exports a deleted Moment with a fingerprint that matches the bytes and the log line", async () => {
    const w = await setup();
    await addEcho(w.b, w.id, "A lovely echo");
    await deleteMoment(w.id, w.a);
    const out = await ex.exportItem(admin, "moment", w.id);
    expect(out.bytes).toBe(Buffer.byteLength(out.json, "utf8"));
    expect(out.sha256).toBe(await sha(out.json));
    expect(out.filename).toBe(`moments-export-moment-${w.id}-${new Date().toISOString().slice(0, 10)}.json`);
    const [line] = await lines("export.made");
    expect(line.detail).toBe(`sha256=${out.sha256} bytes=${out.bytes}`);
    expect(line.target).toMatchObject({ kind: "moment" });

    const file = JSON.parse(out.json);
    expect(file.exportVersion).toBe(1);
    expect(file.madeBy).toBe("boss");
    expect(file.auditHead === null || typeof file.auditHead.seq === "number").toBe(true);
    const item = file.items[0];
    expect(item.moment.title).toBe("Trip");
    expect(item.moment.author.username).toBe("abhi");
    expect(item.moment.companions.map((c: { username: string }) => c.username)).toContain("bela");
    expect(item.echoes[0].text).toBe("A lovely echo");
    expect(item.photos[0]).toMatchObject({ width: 800, height: 600, bytes: 1000 });
    expect(item.history[0]).toMatchObject({ reason: "author_delete", restored: false });
    // no secrets, no photo files, no request notes
    expect(out.json).not.toContain("passwordHash");
    expect(out.json).not.toContain("signed.test");
    expect(out.json).not.toContain("secret-hash");
  });

  it("lists an Echo deleted on its own in its Moment's export, and exports the Echo", async () => {
    const w = await setup();
    const echoId = (await addEcho(w.b, w.id, "Gone early")).id;
    await retention.archiveEcho(new Types.ObjectId(echoId), { kind: "user", id: new Types.ObjectId(w.b) }, "author_delete");
    await deleteMoment(w.id, w.a);
    const moment = JSON.parse((await ex.exportItem(admin, "moment", w.id)).json).items[0];
    expect(moment.removedEchoes[0]).toMatchObject({ id: echoId, text: "Gone early" });
    expect(moment.removedEchoes[0].history[0].reason).toBe("author_delete");
    const echo = JSON.parse((await ex.exportItem(admin, "echo", echoId)).json).items[0];
    expect(echo.echo.text).toBe("Gone early");
  });

  it("marks a restored deletion in the history", async () => {
    const w = await setup();
    await deleteMoment(w.id, w.a);
    await retention.restoreDeleted(admin, (await archiveOf("moment", w.id))!._id.toString(), "back");
    await deleteMoment(w.id, w.a);
    const history = JSON.parse((await ex.exportItem(admin, "moment", w.id)).json).items[0].history;
    expect(history).toHaveLength(2);
    expect(history[0].restored).toBe(true);
    expect(history[1].restored).toBe(false);
  });

  it("exports a deleted account with each archive row of its deletion and only its own audit lines", async () => {
    const w = await setup();
    await del.deleteAccount(w.a, { password: PASSWORD, ip: "1.1.1.1" });
    const file = JSON.parse((await ex.exportItem(admin, "account", w.a)).json);
    const item = file.items[0];
    expect(item.account).toMatchObject({ username: "abhi", email: "abhi@example.com" });
    expect(item.items.map((i: { kind: string }) => i.kind).sort()).toEqual(["friendship", "moment"]);
    expect(item.audit.lines.every((l: { kind: string }) => ["account.deleted"].includes(l.kind))).toBe(true);
    expect(item.audit.truncated).toBe(false);
  });

  it("exports a request with every hold, a gone target as missing, and no notes", async () => {
    const w = await deletedMoment();
    const { id } = await newRequest();
    await lh.addRequestNote(admin, id, "a private note");
    const a = await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "keep" });
    const second = await deletedMoment();
    const b = await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: second.id, reason: "keep too" });
    await lh.releaseHold(admin, b.holdId, "done");
    await M.DeletedItem.deleteMany({ sourceId: second.id }); // purged since
    void a;
    const out = await ex.exportRequest(admin, id);
    const file = JSON.parse(out.json);
    expect(file.kind).toBe("request");
    expect(file.request.reference).toBe("FIR 12/2026");
    expect(file.request.holds).toHaveLength(2);
    expect(file.request.holds.filter((h: { active: boolean }) => h.active)).toHaveLength(1);
    expect(file.items).toHaveLength(2);
    expect(file.items.filter((i: { missing: boolean }) => i.missing)).toHaveLength(1);
    expect(out.json).not.toContain("a private note");
    expect(out.json).not.toContain("notes");
    const [line] = await lines("export.made");
    expect(line.target).toMatchObject({ kind: "request" });
    expect(line.detail).toBe(`sha256=${out.sha256} bytes=${out.bytes} holds=2`);
  });

  it("refuses a file over 3 MB before any line is written, and returns nothing when the line fails", async () => {
    const w = await deletedMoment();
    await M.DeletedItem.updateOne({ kind: "moment", sourceId: w.id }, { $set: { "snapshot.moment.story": "x".repeat(3.2 * 1024 * 1024) } });
    await expect(ex.exportItem(admin, "moment", w.id)).rejects.toMatchObject({ code: "TOO_LARGE" });
    expect(await lines("export.made")).toHaveLength(0);

    const small = await deletedMoment();
    const spy = vi.spyOn(M.AuditEvent, "create").mockRejectedValue(Object.assign(new Error("x"), { code: 1 }));
    await expect(ex.exportItem(admin, "moment", small.id)).rejects.toMatchObject({ code: "AUDIT_FAILED" });
    spy.mockRestore();
    expect(await lines("export.made")).toHaveLength(0);
  });

  it("gives NOT_FOUND for a bad id, a live Moment, and a person or system actor", async () => {
    const w = await setup();
    await expect(ex.exportItem(admin, "moment", "nope")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(ex.exportItem(admin, "moment", w.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(ex.exportItem(admin, "thing", w.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(ex.exportRequest(admin, new Types.ObjectId().toString())).rejects.toMatchObject({ code: "NOT_FOUND" });
    for (const actor of [{ kind: "user" as const, id: new Types.ObjectId() }, { kind: "system" as const, id: null }]) {
      await expect(ex.exportItem(actor, "moment", w.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(ex.exportRequest(actor, w.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });
});

describe("nothing a person sees changes (AC-14) and no typed text in the log (AC-13)", () => {
  it("a held account gets the same answers as one whose window is over", async () => {
    const held = await setup();
    const expired = await setup();
    await del.deleteAccount(held.a, { password: PASSWORD, ip: "1.1.1.1" });
    await del.deleteAccount(expired.a, { password: PASSWORD, ip: "1.1.1.2" });
    await M.User.updateOne({ _id: expired.a }, { $set: { undoUntil: new Date(Date.now() - DAY) } });
    const { id } = await newRequest();
    await lh.placeHold(admin, { requestId: id, targetKind: "account", target: "abhi", reason: "r" });

    const answer = async (username: string, userId: string, ip: string) => {
      const login = await users.verifyLogin({ identifier: username, password: PASSWORD, ip }).then(
        (r) => ({ ok: r }),
        (e) => ({ code: e.code, message: e.message }),
      );
      const restore = await del.restoreAccount(userId).then(
        () => "restored",
        (e) => ({ code: e.code, message: e.message }),
      );
      return { login, restore };
    };
    expect(await answer("abhi", held.a, "5.5.5.5")).toEqual(await answer("abhi2", expired.a, "6.6.6.6"));
  });

  it("writes no request text, note, contact or summary into any audit line", async () => {
    const w = await deletedMoment();
    const { id } = await newRequest({ reference: "REF-UNIQUE-77", authority: "Inspector Rao, rao@police.example, 555-0100", summary: "SUMMARY-UNIQUE asked about the trip" });
    await lh.addRequestNote(admin, id, "NOTE-UNIQUE private");
    const { holdId } = await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "the admin's reason" });
    await lh.extendItem(admin, "moment", w.id, new Date(Date.now() + 400 * DAY).toISOString().slice(0, 10), "extend reason");
    await lh.releaseHold(admin, holdId, "release reason");
    await lh.closeRequest(admin, id, "CLOSING-UNIQUE note");
    await (await import("./hold-export")).exportRequest(admin, id);
    const all = JSON.stringify(await M.AuditEvent.find({}).lean());
    for (const secret of ["REF-UNIQUE-77", "Inspector", "rao@police", "555-0100", "SUMMARY-UNIQUE", "NOTE-UNIQUE", "CLOSING-UNIQUE"]) {
      expect(all).not.toContain(secret);
    }
    // the admin's own reason words are allowed in the reason field
    expect(all).toContain("the admin's reason");
    for (const kind of ["request.recorded", "request.noted", "request.closed", "hold.placed", "hold.released", "retention.extended", "export.made"]) {
      expect((await lines(kind)).length).toBeGreaterThan(0);
    }
  });

  it("no code a person can reach imports the hold or request models or the admin hold modules", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join, relative, sep } = await import("node:path");
    const root = join(process.cwd(), "src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name)) files.push(full);
      }
    };
    walk(root);
    const allowed = [
      "models/legal-hold.ts",
      "models/authority-request.ts",
      "lib/data/legal-holds.ts",
      "lib/data/hold-check.ts",
      "lib/data/hold-export.ts",
      "lib/data/admin-console.ts",
      "app/actions/legal-holds.ts",
    ];
    const adminSide = (rel: string) => rel.startsWith(`app${sep}admin${sep}`) || rel.startsWith(`components${sep}admin${sep}`) || /\.test\.tsx?$/.test(rel);
    const offenders = files
      .map((f) => ({ rel: relative(root, f), text: readFileSync(f, "utf8") }))
      .filter(({ rel }) => !allowed.includes(rel.split(sep).join("/")) && !adminSide(rel))
      .filter(({ text }) => /models\/(legal-hold|authority-request)|data\/(legal-holds|hold-export)|from "\.\/(legal-holds|hold-export)"/.test(text))
      .map(({ rel }) => rel);
    expect(offenders).toEqual([]);
    // the shared check is read only by the restore and sign in paths
    const readers = files
      .map((f) => ({ rel: relative(root, f).split(sep).join("/"), text: readFileSync(f, "utf8") }))
      .filter(({ text }) => /from "\.\/hold-check"|data\/hold-check/.test(text))
      .map(({ rel }) => rel)
      .filter((rel) => !/\.test\.tsx?$/.test(rel))
      .sort();
    // Spec 0026: the purge asks the same question, `isHeld`, before it erases anything.
    expect(readers).toEqual(["lib/data/account-deletion.ts", "lib/data/admin-console.ts", "lib/data/legal-holds.ts", "lib/data/purge.ts", "lib/data/retention.ts", "lib/data/users.ts"]);
  });
});

describe("Held label and home counts (AC-15)", () => {
  it("labels a held deleted Moment in the list and counts requests and held targets", async () => {
    const con = await import("./admin-console");
    const w = await deletedMoment();
    const { id } = await newRequest();
    await newRequest({ reference: "Another" });
    expect((await con.listMoments(admin, {})).rows.find((r) => r.id === w.id)?.held).toBe(false);
    const { holdId } = await lh.placeHold(admin, { requestId: id, targetKind: "moment", target: w.id, reason: "r" });
    expect((await con.listMoments(admin, {})).rows.find((r) => r.id === w.id)?.held).toBe(true);
    expect(await con.consoleCounts(admin)).toMatchObject({ openRequests: 2, legallyHeld: 1 });
    await lh.releaseHold(admin, holdId, "x");
    expect((await con.listMoments(admin, {})).rows.find((r) => r.id === w.id)?.held).toBe(false);
    expect(await con.consoleCounts(admin)).toMatchObject({ legallyHeld: 0 });
  });

  it("labels a held deleted account in the People list", async () => {
    const con = await import("./admin-console");
    const w = await setup();
    await del.deleteAccount(w.a, { password: PASSWORD, ip: "1.1.1.1" });
    const find = async () => (await con.listPeople(admin, {})).rows.find((r) => r.id === w.a);
    expect((await find())?.held).toBe(false);
    const { id } = await newRequest();
    const { holdId } = await lh.placeHold(admin, { requestId: id, targetKind: "account", target: "ABHI", reason: "r" });
    expect((await find())?.held).toBe(true);
    await lh.releaseHold(admin, holdId, "x");
    expect((await find())?.held).toBe(false);
  });
});
