import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isDataError } from "./errors";

// Spec 0023: the audit log. The chain, the check, the wiring of deletes, admin changes and sign ins, search, backfill.

vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async () => undefined,
}));

const SECRET = "test-audit-secret-0123456789abcdefghij";
const ADMIN = { kind: "admin", id: new Types.ObjectId() } as const;

let server: MongoMemoryServer;
let audit: typeof import("./audit");
let retention: typeof import("./retention");
let moments: typeof import("./moments");
let echoes: typeof import("./echoes");
let friends: typeof import("./friends");
let users: typeof import("./users");
let deletion: typeof import("./account-deletion");
let adminAuth: typeof import("./admin-auth");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<string, mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  process.env.SESSION_SECRET = "x".repeat(40);
  process.env.AUDIT_SECRET = SECRET;
  await (await import("@/lib/db")).connectDb();
  audit = await import("./audit");
  retention = await import("./retention");
  moments = await import("./moments");
  echoes = await import("./echoes");
  friends = await import("./friends");
  users = await import("./users");
  deletion = await import("./account-deletion");
  adminAuth = await import("./admin-auth");
  M = {
    AuditEvent: (await import("@/models/audit-event")).AuditEvent,
    AuditAnchor: (await import("@/models/audit-anchor")).AuditAnchor,
    AdminEvent: (await import("@/models/admin-event")).AdminEvent,
    Admin: (await import("@/models/admin")).Admin,
    User: (await import("@/models/user")).User,
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
    Echo: (await import("@/models/echo")).Echo,
    Friendship: (await import("@/models/friendship")).Friendship,
    Notification: (await import("@/models/notification")).Notification,
    DeletedItem: (await import("@/models/deleted-item")).DeletedItem,
    LoginAttempt: (await import("@/models/login-attempt")).LoginAttempt,
    Invite: (await import("@/models/invite")).Invite,
  };
  await Promise.all(Object.values(M).map((m) => m.syncIndexes()));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  process.env.AUDIT_SECRET = SECRET;
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
});

afterEach(() => {
  vi.restoreAllMocks();
});

const lines = () => M.AuditEvent.find().sort({ seq: 1 }).lean();
const kinds = async () => (await lines()).map((l) => l.kind as string);

async function person(username: string, password?: string) {
  if (password) {
    const created = await users.createUser({ username, displayName: username.toUpperCase(), password });
    return created.id;
  }
  const user = await M.User.create({ username, displayName: username.toUpperCase(), passwordHash: "x" });
  return user._id.toString() as string;
}

function photo(prefix: string) {
  const key = `${prefix}/${crypto.randomUUID()}.jpg`;
  return { key, thumbKey: key.replace(/\.jpg$/, "-thumb.jpg"), width: 800, height: 600, bytes: 1000 };
}

async function setup(password?: string) {
  const a = await person("abhi", password);
  const b = await person("bela");
  await friends.requestFriend(a, b);
  await friends.respondFriend(b, a, true);
  const id = moments.reserveMomentId();
  await moments.pinMoment(a, {
    id,
    title: "Secret trip title",
    eventDate: "2020",
    companionIds: [b],
    keepsakes: [photo(`moments/${id}`)],
  });
  return { a, b, id };
}

async function addEcho(viewer: string, momentId: string) {
  return echoes.addEcho(viewer, {
    id: await echoes.reserveEchoId(viewer, momentId),
    momentId,
    text: "Private echo words",
  });
}

describe("the chain (AC-1, AC-3)", () => {
  it("numbers lines 1, 2, 3 with the hash of the one before, a key version, and a clean check", async () => {
    for (let i = 0; i < 3; i++) await audit.recordAudit({ actor: { kind: "system" }, kind: "audit.checked", detail: `n=${i}` });
    const all = await lines();
    expect(all.map((l) => l.seq)).toEqual([1, 2, 3]);
    expect(all[0].prevHash).toBe("0".repeat(64));
    expect(all[1].prevHash).toBe(all[0].hash);
    expect(all[2].prevHash).toBe(all[1].hash);
    expect(all.every((l) => l.v === 1 && /^[0-9a-f]{64}$/.test(l.hash))).toBe(true);
    const result = await audit.verifyAuditChain();
    expect(result).toMatchObject({ ok: true, checked: 3 });
  });

  it("makes 20 parallel writes into 20 consecutive lines with a valid chain", async () => {
    await Promise.all(
      Array.from({ length: 20 }, (_, i) => audit.recordAudit({ actor: { kind: "system" }, kind: "audit.checked", detail: `p=${i}` })),
    );
    expect((await lines()).map((l) => l.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(await audit.verifyAuditChain()).toMatchObject({ ok: true, checked: 20 });
  });

  it("gives up with AUDIT_FAILED after 20 lost races", async () => {
    const spy = vi.spyOn(M.AuditEvent, "create").mockRejectedValue({ code: 11000, keyPattern: { seq: 1 } });
    const failed = await audit.recordAudit({ actor: { kind: "system" }, kind: "audit.checked" }).catch((e) => e);
    expect(isDataError(failed, "AUDIT_FAILED")).toBe(true);
    expect(spy).toHaveBeenCalledTimes(20);
  });

  it("stops with an error and writes nothing without a long enough AUDIT_SECRET", async () => {
    process.env.AUDIT_SECRET = "short";
    await expect(audit.recordAudit({ actor: { kind: "system" }, kind: "audit.checked" })).rejects.toThrow(/AUDIT_SECRET/);
    expect(await M.AuditEvent.countDocuments()).toBe(0);
  });

  it("stores the actor's username copy and never an empty value", async () => {
    const a = await person("abhi");
    await audit.recordAudit({ actor: { kind: "user", id: a }, kind: "user.sign_out", subjectIds: [a, a] });
    const [line] = await lines();
    expect(line.actor.name).toBe("abhi");
    expect(line.subjectIds).toHaveLength(1);
  });
});

describe("the chain check (AC-4, AC-12, AC-13)", () => {
  async function five() {
    for (let i = 0; i < 5; i++) await audit.recordAudit({ actor: { kind: "system" }, kind: "audit.checked", detail: `n=${i}` });
    return lines();
  }

  it("names a changed field", async () => {
    const all = await five();
    await M.AuditEvent.collection.updateOne({ _id: all[2]._id }, { $set: { detail: "edited" } });
    expect(await audit.verifyAuditChain()).toMatchObject({ ok: false, at: 3, why: "hash_mismatch" });
  });

  it("names a removed middle line", async () => {
    const all = await five();
    await M.AuditEvent.collection.deleteOne({ _id: all[1]._id });
    expect(await audit.verifyAuditChain()).toMatchObject({ ok: false, at: 2, why: "gap" });
  });

  it("names a changed prevHash", async () => {
    const all = await five();
    await M.AuditEvent.collection.updateOne({ _id: all[3]._id }, { $set: { prevHash: "f".repeat(64) } });
    expect(await audit.verifyAuditChain()).toMatchObject({ ok: false, at: 4, why: "prev_mismatch" });
  });

  it("catches two lines whose contents were swapped", async () => {
    const all = await five();
    await M.AuditEvent.collection.updateOne({ _id: all[1]._id }, { $set: { detail: all[2].detail, hash: all[2].hash, prevHash: all[2].prevHash } });
    await M.AuditEvent.collection.updateOne({ _id: all[2]._id }, { $set: { detail: all[1].detail, hash: all[1].hash, prevHash: all[1].prevHash } });
    const result = await audit.verifyAuditChain();
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ at: 2 });
  });

  it("writes the head into the check line, and fails when the head is below the last recorded one", async () => {
    await five();
    await audit.runAuditCheck({ kind: "system" });
    expect((await lines()).at(-1)?.detail).toMatch(/^ok head=5 hash=[0-9a-f]{12}$/);
    // A later check line that recorded a higher head than the chain now has means lines were taken off the end.
    // (Taking lines off the end also takes the check line that recorded them, so the outside copy of the head is the
    // real defence; this proves the comparison itself.)
    await audit.recordAudit({ actor: { kind: "system" }, kind: "audit.checked", detail: "ok head=99 hash=abc" });
    expect(await audit.verifyAuditChain()).toMatchObject({ ok: false, why: "head_lower" });
  });

  it("records a broken result as audit.checked", async () => {
    const all = await five();
    await M.AuditEvent.collection.updateOne({ _id: all[0]._id }, { $set: { detail: "edited" } });
    const result = await audit.runAuditCheck({ kind: "system" });
    expect(result.ok).toBe(false);
    expect((await lines()).at(-1)?.detail).toBe("broken at=1 why=hash_mismatch");
  });

  describe("the anchor (AC-12)", () => {
    const oldDate = () => new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);

    async function anchorAfter(seq: number, at: Date, tamperMac = false) {
      const all = await lines();
      const line = all.find((l) => l.seq === seq)!;
      await M.AuditEvent.collection.deleteMany({ seq: { $lte: seq } });
      await M.AuditAnchor.create({
        seq,
        hash: line.hash,
        at,
        mac: tamperMac ? "0".repeat(64) : audit.computeAnchorMac(seq, line.hash, at),
      });
    }

    it("passes when old lines are gone and the anchor is signed and old enough", async () => {
      await five();
      await anchorAfter(2, oldDate());
      expect(await audit.verifyAuditChain()).toMatchObject({ ok: true, checked: 3 });
    });

    it("fails with a wrong mac, a recent anchor, or a wrong hash", async () => {
      await five();
      await anchorAfter(2, oldDate(), true);
      expect(await audit.verifyAuditChain()).toMatchObject({ ok: false, why: "bad_anchor" });

      await M.AuditAnchor.deleteMany({});
      const at = new Date();
      await M.AuditAnchor.create({ seq: 2, hash: "a".repeat(64), at, mac: audit.computeAnchorMac(2, "a".repeat(64), at) });
      expect(await audit.verifyAuditChain()).toMatchObject({ ok: false, why: "anchor_mismatch" });

      await M.AuditAnchor.deleteMany({});
      const old = oldDate();
      await M.AuditAnchor.create({ seq: 2, hash: "a".repeat(64), at: old, mac: audit.computeAnchorMac(2, "a".repeat(64), old) });
      expect(await audit.verifyAuditChain()).toMatchObject({ ok: false, why: "prev_mismatch" });
    });
  });
});

describe("deletes write their line first (AC-5, AC-11)", () => {
  it("writes one content.deleted line for a Moment with its people, counts and no content", async () => {
    const { a, b, id } = await setup();
    await addEcho(b, id);
    await moments.deleteMoment(a, id);

    const all = await lines();
    expect(all.map((l) => l.kind)).toEqual(["content.deleted"]);
    const [line] = all;
    expect(line.actor).toMatchObject({ kind: "user", name: "abhi" });
    expect(String(line.target.id)).toBe(id);
    expect(line.target.kind).toBe("moment");
    expect(line.subjectIds.map(String).sort()).toEqual([a, b].sort());
    expect(line.detail).toBe("reason=author_delete keepsakes=1 echoes=1");
    const text = JSON.stringify(all);
    expect(text).not.toContain("Secret trip title");
    expect(text).not.toContain("Private echo words");
  });

  it("writes one line for an Echo", async () => {
    const { a, b, id } = await setup();
    const echo = await addEcho(b, id);
    await echoes.deleteEcho(b, (echo as { id: string }).id);
    expect(await kinds()).toEqual(["content.deleted"]);
    expect((await lines())[0].target.kind).toBe("echo");
    expect(a).toBeTruthy();
  });

  it("deletes nothing when the line cannot be written", async () => {
    const { a, id } = await setup();
    process.env.AUDIT_SECRET = "short";
    await expect(moments.deleteMoment(a, id)).rejects.toThrow();
    expect(await M.Moment.countDocuments({ _id: id })).toBe(1);
    expect(await M.DeletedItem.countDocuments()).toBe(0);
  });

  it("writes action.failed when the archive row cannot be made", async () => {
    const { a, id } = await setup();
    vi.spyOn(M.DeletedItem, "create").mockRejectedValueOnce(new Error("disk full"));
    await expect(moments.deleteMoment(a, id)).rejects.toThrow("disk full");
    const all = await lines();
    expect(all.map((l) => l.kind)).toEqual(["content.deleted", "action.failed"]);
    expect(all[1].detail).toBe("of=1");
    expect(await M.Moment.countDocuments({ _id: id })).toBe(1);
  });

  it("writes no second line when a delete is run again or the Moment is already gone", async () => {
    const { a, id } = await setup();
    await moments.deleteMoment(a, id);
    await retention.archiveMoment(new Types.ObjectId(id), { kind: "user", id: new Types.ObjectId(a) }, "author_delete");
    await retention.archiveMoment(new Types.ObjectId(), { kind: "user", id: new Types.ObjectId(a) }, "author_delete");
    expect(await kinds()).toEqual(["content.deleted"]);
  });

  it("writes one account.deleted line for an account and none for its Moments", async () => {
    const { a, id } = await setup("a long password");
    await deletion.deleteAccount(a, { password: "a long password", ip: "1.1.1.1" });
    const all = await lines();
    expect(all.map((l) => l.kind)).toEqual(["account.deleted"]);
    expect(all[0].detail).toBe("moments=1 friendships=1");
    expect(String(all[0].target.id)).toBe(a);
    expect(await M.Moment.countDocuments({ _id: id })).toBe(0);
    // Finishing it again writes nothing more.
    await deletion.finishAccountDeletion(a);
    expect(await M.AuditEvent.countDocuments()).toBe(1);
  });

  it("does not delete an account when the line cannot be written", async () => {
    const { a } = await setup("a long password");
    process.env.AUDIT_SECRET = "short";
    await expect(deletion.deleteAccount(a, { password: "a long password", ip: "1.1.1.1" })).rejects.toThrow();
    const user = await M.User.findById(a).lean();
    expect(user?.deletedAt).toBeUndefined();
  });
});

describe("admin changes and reads (AC-6, AC-7)", () => {
  async function deletedMoment() {
    const { a, b, id } = await setup();
    await moments.deleteMoment(a, id);
    const row = await M.DeletedItem.findOne().lean();
    return { a, b, id, archiveId: String(row!._id) };
  }

  it("extendPurge writes its line with the reason and the dates, and stops when the line fails", async () => {
    const { archiveId } = await deletedMoment();
    const date = new Date(Date.now() + 400 * 24 * 60 * 60 * 1000);
    const before = (await M.DeletedItem.findById(archiveId).lean())!.purgeAfter;

    process.env.AUDIT_SECRET = "short";
    await expect(retention.extendPurge(ADMIN, archiveId, date, "court order")).rejects.toThrow();
    expect((await M.DeletedItem.findById(archiveId).lean())!.purgeAfter).toEqual(before);

    process.env.AUDIT_SECRET = SECRET;
    await retention.extendPurge(ADMIN, archiveId, date, "court order");
    const line = (await lines()).at(-1)!;
    expect(line.kind).toBe("retention.extended");
    expect(line.reason).toBe("court order");
    expect(line.detail).toBe(`from=${before.toISOString().slice(0, 10)} to=${date.toISOString().slice(0, 10)} archive=${archiveId}`);
    expect(line.actor.kind).toBe("admin");
  });

  it("an empty note still gives INVALID_DATE and writes nothing", async () => {
    const { archiveId } = await deletedMoment();
    const before = await M.AuditEvent.countDocuments();
    const failed = await retention.extendPurge(ADMIN, archiveId, new Date(Date.now() + 4e10), "  ").catch((e) => e);
    expect(isDataError(failed, "INVALID_DATE")).toBe(true);
    expect(await M.AuditEvent.countDocuments()).toBe(before);
  });

  it("restoreDeleted needs a reason from an admin, writes item.restored, and a person's own undo needs none", async () => {
    const { a, id, archiveId } = await deletedMoment();
    const refused = await retention.restoreDeleted(ADMIN, archiveId).catch((e) => e);
    expect(isDataError(refused, "INVALID_INPUT")).toBe(true);
    expect(await M.Moment.countDocuments({ _id: id })).toBe(0);

    await retention.restoreDeleted(ADMIN, archiveId, "deleted by mistake");
    const line = (await lines()).at(-1)!;
    expect(line.kind).toBe("item.restored");
    expect(line.reason).toBe("deleted by mistake");
    expect(line.detail).toBe(`archive=${archiveId}`);
    expect(String(line.target.id)).toBe(id);

    await moments.deleteMoment(a, id);
    const again = String((await M.DeletedItem.findOne({ active: true }).lean())!._id);
    await retention.restoreDeleted({ kind: "user", id: new Types.ObjectId(a) }, again);
    expect((await lines()).at(-1)!.kind).toBe("item.restored");
  });

  it("restoreAccountAsAdmin needs a reason and writes account.restored", async () => {
    const { a } = await setup("a long password");
    await deletion.deleteAccount(a, { password: "a long password", ip: "1.1.1.1" });
    const refused = await deletion.restoreAccountAsAdmin(ADMIN, a, "").catch((e) => e);
    expect(isDataError(refused, "INVALID_INPUT")).toBe(true);
    await deletion.restoreAccountAsAdmin(ADMIN, a, "owner asked by phone");
    const line = (await lines()).at(-1)!;
    expect(line).toMatchObject({ kind: "account.restored", reason: "owner asked by phone" });
  });

  it("getDeleted writes admin.viewed and fails closed; listDeleted writes nothing", async () => {
    const { archiveId } = await deletedMoment();
    const before = await M.AuditEvent.countDocuments();
    await retention.listDeleted(ADMIN);
    expect(await M.AuditEvent.countDocuments()).toBe(before);

    process.env.AUDIT_SECRET = "short";
    await expect(retention.getDeleted(ADMIN, archiveId)).rejects.toThrow();

    process.env.AUDIT_SECRET = SECRET;
    const item = await retention.getDeleted(ADMIN, archiveId);
    expect(item.id).toBe(archiveId);
    const line = (await lines()).at(-1)!;
    expect(line).toMatchObject({ kind: "admin.viewed", detail: `archive=${archiveId}` });
    expect(line.reason).toBeUndefined();
  });
});

describe("sign in lines (AC-8)", () => {
  it("writes user.sign_in_failed for a wrong password on a real account, with address and browser, and nothing for an unknown name", async () => {
    const a = await person("abhi", "a long password");
    const bad = await users
      .verifyLogin({ identifier: "abhi", password: "not the password", ip: "5.5.5.5", userAgent: "agent mail me at x@example.com" })
      .catch((e) => e);
    expect(isDataError(bad, "INVALID_CREDENTIALS")).toBe(true);
    await users.verifyLogin({ identifier: "nobody", password: "not the password", ip: "5.5.5.6" }).catch(() => undefined);

    const all = await lines();
    expect(all.map((l) => l.kind)).toEqual(["user.sign_in_failed"]);
    expect(String(all[0].actor.id)).toBe(a);
    expect(all[0].subjectIds.map(String)).toEqual([a]);
    expect(all[0].ip).toBe("5.5.5.5");
    expect(all[0].userAgent).toBe("agent mail me at x@example.com");
    expect(JSON.stringify(all)).not.toContain("nobody");
    expect(JSON.stringify(all)).not.toContain("not the password");
  });

  it("marks a wrong password on a pending or deleted account, and a log problem never changes the answer", async () => {
    const created = await users.createUser({ username: "pending", displayName: "P", password: "a long password", email: "p@example.com" });
    expect(created.pending).toBe(true);
    await users.verifyLogin({ identifier: "pending", password: "nope nope nope", ip: "5.5.5.5" }).catch(() => undefined);
    expect((await lines()).at(-1)!.detail).toBe("state=pending");

    process.env.AUDIT_SECRET = "short";
    const still = await users.verifyLogin({ identifier: "pending", password: "nope nope nope", ip: "5.5.5.7" }).catch((e) => e);
    expect(isDataError(still, "INVALID_CREDENTIALS")).toBe(true);
  });
});

describe("admin sign in mirror and backfill (AC-9)", () => {
  it("copies each AdminEvent once, in time order, and the live mirror is not copied again", async () => {
    const adminId = new Types.ObjectId();
    await M.AdminEvent.create([
      { kind: "password_wrong", at: new Date("2026-01-01T10:00:00Z"), ip: "1.1.1.1", userAgent: "ua", detail: "password" },
      { kind: "device_used", at: new Date("2026-01-01T09:00:00Z"), adminId, ip: "1.1.1.2", userAgent: "ua" },
    ]);
    expect(await audit.backfillAdminEvents()).toBe(2);
    const all = await lines();
    expect(all.map((l) => l.kind)).toEqual(["admin.device_used", "admin.password_wrong"]);
    expect(all[0].target.kind).toBe("device");
    expect(String(all[0].actor.id)).toBe(String(adminId));
    expect(all[1].actor.id).toBeUndefined();
    expect(all[1].detail).toBe("password");
    expect(all.every((l) => l.sourceId)).toBe(true);
    expect(await audit.backfillAdminEvents()).toBe(0);

    await adminAuth.recordAdminEvent("sign_out", { ip: "2.2.2.2", userAgent: "ua" }, { adminId });
    expect(await M.AuditEvent.countDocuments()).toBe(3);
    expect(await audit.backfillAdminEvents()).toBe(0);
    expect(await audit.verifyAuditChain()).toMatchObject({ ok: true, checked: 3 });
  });
});

describe("recordAdminView, no secrets (AC-7, AC-11)", () => {
  it("fails closed", async () => {
    process.env.AUDIT_SECRET = "short";
    await expect(audit.recordAdminView(ADMIN, { kind: "moment", id: new Types.ObjectId() }, [])).rejects.toThrow();
  });

  it("clips detail to 300 characters and keeps a reason as the admin wrote it", async () => {
    await audit.recordAudit({ actor: ADMIN, kind: "retention.extended", detail: "x".repeat(500), reason: "  why  " });
    const [line] = await lines();
    expect(line.detail).toHaveLength(300);
    expect(line.reason).toBe("why");
  });
});

describe("search (AC-10)", () => {
  async function seed() {
    const a = await person("abhi");
    const b = await person("bela");
    await audit.recordAudit({ actor: { kind: "user", id: a }, kind: "user.sign_in", subjectIds: [a], ip: "1.1.1.1", userAgent: "ua" });
    await audit.recordAudit({
      actor: ADMIN,
      kind: "admin.viewed",
      target: { kind: "moment", id: new Types.ObjectId("aaaaaaaaaaaaaaaaaaaaaaaa") },
      subjectIds: [b],
    });
    await audit.recordAudit({ actor: { kind: "system" }, kind: "admin.sign_in", detail: "mirror" });
    return { a, b };
  }

  it("filters by person (a deleted account too), item, kind and date, newest first", async () => {
    const { b } = await seed();
    const all = await audit.searchAudit({});
    expect(all.rows.map((r) => r.seq)).toEqual([3, 2, 1]);
    expect(all.rows.at(-1)).toMatchObject({ actorName: "abhi", subjects: ["abhi"] });

    expect((await audit.searchAudit({ person: "Bela" })).rows.map((r) => r.kind)).toEqual(["admin.viewed"]);
    await M.User.updateOne({ _id: b }, { $set: { deletedAt: new Date() } });
    expect((await audit.searchAudit({ person: "bela" })).rows).toHaveLength(1);

    expect((await audit.searchAudit({ item: "aaaaaaaaaaaaaaaaaaaaaaaa" })).rows).toHaveLength(1);
    expect((await audit.searchAudit({ kind: "admin.*" })).rows.map((r) => r.kind)).toEqual(["admin.sign_in", "admin.viewed"]);
    expect((await audit.searchAudit({ kind: "user.sign_in" })).rows).toHaveLength(1);

    const today = new Date().toISOString().slice(0, 10);
    expect((await audit.searchAudit({ from: today, to: today })).rows).toHaveLength(3);
    expect((await audit.searchAudit({ from: "2001-01-01", to: "2001-01-02" })).notice).toBe("No lines match.");
  });

  it("gives a short notice, not rows, for a bad filter", async () => {
    await seed();
    for (const filter of [{ person: "nobody" }, { item: "zzz" }, { kind: "made.up" }, { from: "yesterday" }, { after: "abc" }]) {
      const page = await audit.searchAudit(filter);
      expect(page.rows).toEqual([]);
      expect(page.notice).toBeTruthy();
    }
  });

  it("pages 50 at a time with a next number", async () => {
    await M.AuditEvent.deleteMany({});
    for (let i = 0; i < 55; i++) await audit.recordAudit({ actor: { kind: "system" }, kind: "audit.checked", detail: `n=${i}` });
    const first = await audit.searchAudit({});
    expect(first.rows).toHaveLength(50);
    expect(first.rows[0].seq).toBe(55);
    expect(first.next).toBe(6);
    const second = await audit.searchAudit({ after: String(first.next) });
    expect(second.rows.map((r) => r.seq)).toEqual([5, 4, 3, 2, 1]);
    expect(second.next).toBeNull();
  });
});
