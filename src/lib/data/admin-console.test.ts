import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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

// Spec 0024: the admin console's data module. Lists, details, delete, restore, counts, and the no edit walk.

vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async () => {},
  signedAdminPhotoUrl: async (key: string) =>
    `https://signed.test/${key}?exp=900`,
}));

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let moments: typeof import("./moments");
let echoes: typeof import("./echoes");
let retention: typeof import("./retention");
let con: typeof import("./admin-console");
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
  retention = await import("./retention");
  con = await import("./admin-console");
  M = {
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
    User: (await import("@/models/user")).User,
    Friendship: (await import("@/models/friendship")).Friendship,
    Echo: (await import("@/models/echo")).Echo,
    Notification: (await import("@/models/notification")).Notification,
    DeletedItem: (await import("@/models/deleted-item")).DeletedItem,
    Admin: (await import("@/models/admin")).Admin,
    AuditEvent: (await import("@/models/audit-event")).AuditEvent,
    AuditAnchor: (await import("@/models/audit-anchor")).AuditAnchor,
    Invite: (await import("@/models/invite")).Invite,
  };
  await (await import("@/lib/db")).connectDb();
  await Promise.all(Object.values(M).map((m) => m.syncIndexes()));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
  const row = await M.Admin.create({
    username: "boss",
    email: "boss@example.com",
    passwordHash: "x",
  });
  admin = { kind: "admin", id: row._id };
});

async function person(username: string, extra: Record<string, unknown> = {}) {
  const user = await M.User.create({
    username,
    displayName: username.toUpperCase(),
    passwordHash: "secret-hash",
    email: `${username}@example.com`,
    emailVerifiedAt: new Date(),
    ...extra,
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

async function setup(title = "Trip") {
  const a = await person(`abhi${Math.floor(Math.random() * 1e6)}`);
  const b = await person(`bela${Math.floor(Math.random() * 1e6)}`);
  await befriend(a, b);
  const id = moments.reserveMomentId();
  await moments.pinMoment(a, {
    id,
    title,
    eventDate: "2020",
    companionIds: [b],
    keepsakes: [photo(`moments/${id}`)],
  });
  return { a, b, id };
}

async function addEcho(viewer: string, momentId: string, text = "Lovely") {
  return echoes.addEcho(viewer, {
    id: await echoes.reserveEchoId(viewer, momentId),
    momentId,
    text,
  });
}

const lines = (kind: string) => M.AuditEvent.find({ kind }).lean();
const days = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

describe("only an admin (AC-1)", () => {
  it("refuses a person and the system on every function", async () => {
    const { id } = await setup();
    for (const actor of [
      { kind: "user" as const, id: new Types.ObjectId() },
      { kind: "system" as const, id: null },
    ]) {
      await expect(con.listMoments(actor, {})).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(con.getMomentDetail(actor, id)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(con.listPeople(actor, {})).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(con.consoleCounts(actor)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(
        con.adminDelete(actor, "moment", id, "spam", "x"),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect(await M.DeletedItem.countDocuments()).toBe(0);
  });
});

describe("adminDelete (AC-10, AC-14)", () => {
  it("archives with reason admin, the type and note, and one audit line with the reason", async () => {
    const { id } = await setup();
    await con.adminDelete(
      admin,
      "moment",
      id,
      "reported",
      "Reported by a family member",
    );
    const row = await M.DeletedItem.findOne({ kind: "moment" }).lean();
    expect(row?.reason).toBe("admin");
    expect(row?.adminReasonType).toBe("reported");
    expect(row?.reasonNote).toBe("Reported by a family member");
    expect(row?.deletedBy.kind).toBe("admin");
    expect(await M.Moment.countDocuments()).toBe(0);
    const log = await lines("content.deleted");
    expect(log).toHaveLength(1);
    expect(log[0].reason).toBe("Reported by a family member");
    expect(log[0].detail).toContain("type=reported");
    // the author is not told
    expect(await M.Notification.countDocuments({ momentId: id })).toBe(0);
  });

  it("refuses an empty note, an unknown type and a failing audit write, and deletes nothing", async () => {
    const { id } = await setup();
    await expect(
      con.adminDelete(admin, "moment", id, "spam", "  "),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(
      con.adminDelete(admin, "moment", id, "nonsense", "note"),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    process.env.AUDIT_SECRET = "short";
    await expect(
      con.adminDelete(admin, "moment", id, "spam", "note"),
    ).rejects.toThrow();
    process.env.AUDIT_SECRET = "a".repeat(40);
    expect(await M.Moment.countDocuments()).toBe(1);
    expect(await M.DeletedItem.countDocuments()).toBe(0);
  });

  it("says ALREADY_DELETED on a second press and when a person deleted it first, with one archive row", async () => {
    const { a, id } = await setup();
    await con.adminDelete(admin, "moment", id, "spam", "first");
    await expect(
      con.adminDelete(admin, "moment", id, "spam", "again"),
    ).rejects.toMatchObject({ code: "ALREADY_DELETED" });
    expect(await M.DeletedItem.countDocuments()).toBe(1);

    const other = await setup("Second");
    await moments.deleteMoment(other.a, other.id);
    expect(
      isDataError(
        await con
          .adminDelete(admin, "moment", other.id, "spam", "n")
          .catch((e) => e),
        "ALREADY_DELETED",
      ),
    ).toBe(true);
    expect(a).toBeTruthy();
  });

  it("deletes an Echo and keeps the Moment live", async () => {
    const { a, b, id } = await setup();
    const echo = await addEcho(b, id);
    await con.adminDelete(admin, "echo", echo.id, "other", "Not kind");
    expect(await M.Echo.countDocuments()).toBe(0);
    expect(await M.Moment.countDocuments()).toBe(1);
    expect(
      (await M.DeletedItem.findOne({ kind: "echo" }).lean())?.adminReasonType,
    ).toBe("other");
    expect(a).toBeTruthy();
  });

  it("answers NOT_FOUND for an id that is nothing", async () => {
    await expect(
      con.adminDelete(
        admin,
        "moment",
        new Types.ObjectId().toString(),
        "spam",
        "n",
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      con.adminDelete(admin, "moment", "nope", "spam", "n"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("adminRestore (AC-11, AC-14)", () => {
  it("restores with a note and writes item.restored with the reason; a second press is refused", async () => {
    const { id } = await setup();
    await con.adminDelete(admin, "moment", id, "spam", "oops");
    const row = await M.DeletedItem.findOne({ kind: "moment" }).lean();
    await expect(
      con.adminRestore(admin, row!._id.toString(), " "),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await con.adminRestore(admin, row!._id.toString(), "Mistake");
    expect(await M.Moment.countDocuments()).toBe(1);
    const log = await lines("item.restored");
    expect(log).toHaveLength(1);
    expect(log[0].reason).toBe("Mistake");
    await expect(
      con.adminRestore(admin, row!._id.toString(), "again"),
    ).rejects.toMatchObject({ code: "NOT_RESTORABLE" });
    expect(await M.Moment.countDocuments()).toBe(1);
  });

  it("refuses a Moment whose author account is deleted, and changes no data", async () => {
    const { a, id } = await setup();
    await con.adminDelete(admin, "moment", id, "spam", "n");
    await M.User.updateOne({ _id: a }, { $set: { deletedAt: new Date() } });
    const row = await M.DeletedItem.findOne({ kind: "moment" }).lean();
    await expect(
      con.adminRestore(admin, row!._id.toString(), "try"),
    ).rejects.toMatchObject({ code: "NOT_RESTORABLE" });
    expect(await M.Moment.countDocuments()).toBe(0);
  });
});

describe("listMoments (AC-4, AC-16)", () => {
  it("merges live and deleted rows, filters by status, author, id and date", async () => {
    const one = await setup("Alpha");
    const two = await setup("Beta");
    await con.adminDelete(admin, "moment", two.id, "spam", "n");

    const all = await con.listMoments(admin, {});
    expect(all.rows.map((r) => [r.snippet, r.deleted])).toEqual([
      ["Beta", true],
      ["Alpha", false],
    ]);
    expect(all.rows[0].banner).toMatchObject({
      deletedBy: "admin boss",
      reasonType: "Spam",
    });
    expect(all.rows[0].banner?.daysLeft).toBeGreaterThan(170);
    expect(
      (await con.listMoments(admin, { status: "live" })).rows.map(
        (r) => r.snippet,
      ),
    ).toEqual(["Alpha"]);
    expect(
      (await con.listMoments(admin, { status: "deleted" })).rows.map(
        (r) => r.snippet,
      ),
    ).toEqual(["Beta"]);
    expect(
      (await con.listMoments(admin, { id: two.id })).rows.map((r) => r.snippet),
    ).toEqual(["Beta"]);
    const authorName = (await M.User.findById(one.a).lean())!.username;
    expect(
      (await con.listMoments(admin, { author: authorName })).rows.map(
        (r) => r.snippet,
      ),
    ).toEqual(["Alpha"]);
    expect(
      (await con.listMoments(admin, { from: "2999-01-01" })).rows,
    ).toHaveLength(0);
    expect(
      (await con.listMoments(admin, { to: "2000-01-01" })).rows,
    ).toHaveLength(0);
  });

  it("does not list a restored item as deleted, and never lists friendship archive rows", async () => {
    const { id } = await setup("Gamma");
    await con.adminDelete(admin, "moment", id, "spam", "n");
    const row = await M.DeletedItem.findOne({ kind: "moment" }).lean();
    await con.adminRestore(admin, row!._id.toString(), "back");
    const rows = (await con.listMoments(admin, {})).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].deleted).toBe(false);
  });

  it("pages 25 at a time across live and deleted rows with equal times", async () => {
    const author = await person("pager");
    const same = new Date("2026-01-01T00:00:00Z");
    const docs = Array.from({ length: 30 }, (_, i) => ({
      title: `m${i}`,
      eventDate: "2020",
      eventSortKey: same,
      authorId: author,
      companionIds: [author],
      createdAt: same,
    }));
    await M.Moment.insertMany(docs);
    const gone = await M.Moment.find().limit(10).lean();
    for (const m of gone)
      await con.adminDelete(admin, "moment", m._id.toString(), "other", "n");

    const seen = new Set<string>();
    let after: string | undefined;
    let pages = 0;
    do {
      const page = await con.listMoments(admin, { after });
      page.rows.forEach((r) => seen.add(r.id));
      after = page.next ?? undefined;
      pages += 1;
      expect(page.rows.length).toBeLessThanOrEqual(25);
    } while (after && pages < 5);
    expect(seen.size).toBe(30);
    expect(pages).toBe(2);
  });

  it("gives a notice, never an error, for bad input", async () => {
    for (const filter of [
      { id: "zzz" },
      { from: "26-11-2026" },
      { to: "nope" },
      { after: "garbage" },
      { author: "nobody_here" },
    ]) {
      const page = await con.listMoments(admin, filter);
      expect(page.rows).toEqual([]);
      expect(page.notice).toBeTruthy();
    }
    expect(
      (await con.listMoments(admin, { author: "x".repeat(300) })).notice,
    ).toBeTruthy();
  });
});

describe("getMomentDetail (AC-7, AC-9, AC-12)", () => {
  it("shows a live Moment fully and writes no admin.viewed line", async () => {
    const { b, id } = await setup();
    await addEcho(b, id, "Nice one");
    const detail = await con.getMomentDetail(admin, id);
    expect(detail.banner).toBeNull();
    expect(detail.title).toBe("Trip");
    expect(detail.echoes.map((e) => e.text)).toEqual(["Nice one"]);
    expect(detail.photos).toHaveLength(1);
    expect(detail.photos[0].fullUrl).toMatch(
      /^https:\/\/signed\.test\/moments\//,
    );
    expect(detail.companions).toHaveLength(2);
    expect(await lines("admin.viewed")).toHaveLength(0);
  });

  it("shows a deleted Moment from the archive with a banner, and writes one admin.viewed line", async () => {
    const { b, id } = await setup();
    await addEcho(b, id, "Gone soon");
    await con.adminDelete(admin, "moment", id, "unsafe", "Unsafe content");
    const detail = await con.getMomentDetail(admin, id);
    expect(detail.banner).toMatchObject({
      deletedBy: "admin boss",
      reasonType: "Illegal or unsafe",
      note: "Unsafe content",
    });
    expect(detail.echoes.map((e) => e.text)).toEqual(["Gone soon"]);
    expect(detail.photos).toHaveLength(1);
    expect(await lines("admin.viewed")).toHaveLength(1);
    expect(detail.history.some((h) => h.kind === "content.deleted")).toBe(true);
  });

  it("lists Echoes deleted on their own before the Moment was deleted", async () => {
    const { b, id } = await setup();
    const echo = await addEcho(b, id, "Removed early");
    await con.adminDelete(admin, "echo", echo.id, "spam", "n");
    await con.adminDelete(admin, "moment", id, "spam", "n");
    const detail = await con.getMomentDetail(admin, id);
    expect(detail.removedEchoes.map((r) => r.snippet)).toEqual([
      "Removed early",
    ]);
  });

  it("fails closed: no audit line, no deleted read", async () => {
    const { id } = await setup();
    await con.adminDelete(admin, "moment", id, "spam", "n");
    process.env.AUDIT_SECRET = "short";
    await expect(con.getMomentDetail(admin, id)).rejects.toThrow();
    process.env.AUDIT_SECRET = "a".repeat(40);
  });

  it("is NOT_FOUND for junk and unknown ids", async () => {
    await expect(con.getMomentDetail(admin, "junk")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      con.getMomentDetail(admin, new Types.ObjectId().toString()),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("Echoes (AC-5, AC-8)", () => {
  it("lists, opens live and deleted, and redirects an Echo deleted with its Moment", async () => {
    const { a, b, id } = await setup();
    const live = await addEcho(b, id, "Stays");
    const own = await addEcho(a, id, "Deleted alone");
    await con.adminDelete(admin, "echo", own.id, "spam", "n");
    const together = await addEcho(b, id, "Goes with the Moment");

    const list = await con.listEchoes(admin, {});
    expect(list.rows.map((r) => [r.snippet, r.deleted]).sort()).toEqual(
      [
        ["Deleted alone", true],
        ["Goes with the Moment", false],
        ["Stays", false],
      ].sort(),
    );

    const liveDetail = await con.getEchoDetail(admin, live.id);
    expect("detail" in liveDetail && liveDetail.detail.text).toBe("Stays");
    // Spec 0026 follow up (feature 36): the like count of an Echo, a number only.
    expect("detail" in liveDetail && liveDetail.detail.likes).toBe(0);
    await M.Echo.updateOne({ _id: live.id }, { $set: { likedByIds: [a, b] } });
    const liked = await con.getEchoDetail(admin, live.id);
    expect("detail" in liked && liked.detail.likes).toBe(2);
    const deletedDetail = await con.getEchoDetail(admin, own.id);
    expect(
      "detail" in deletedDetail && deletedDetail.detail.banner?.reasonType,
    ).toBe("Spam");

    await con.adminDelete(admin, "moment", id, "spam", "n");
    const moved = await con.getEchoDetail(admin, together.id);
    expect(moved).toEqual({ redirectToMoment: id });
    // the echo deleted together with the Moment has no row of its own in the list
    expect(
      (await con.listEchoes(admin, { status: "deleted" })).rows.map(
        (r) => r.snippet,
      ),
    ).toEqual(["Deleted alone"]);
  });
});

describe("People (AC-3, AC-6)", () => {
  it("hides pending sign ups, searches by username, name and email, and filters", async () => {
    await person("amy");
    await person("bob", { email: "bobby@corp.test" });
    await person("cat", { deletedAt: new Date(), purgeAfter: days(100) });
    await person("pending_pete", { pendingUntil: days(5) });

    const all = await con.listPeople(admin, {});
    expect(all.rows.map((r) => r.username).sort()).toEqual([
      "amy",
      "bob",
      "cat",
    ]);
    expect(
      all.rows.find((r) => r.username === "cat")?.deleted?.daysLeft,
    ).toBeGreaterThan(90);
    expect(
      (await con.listPeople(admin, { q: "corp.test" })).rows.map(
        (r) => r.username,
      ),
    ).toEqual(["bob"]);
    expect(
      (await con.listPeople(admin, { q: "AMY" })).rows.map((r) => r.username),
    ).toEqual(["amy"]);
    expect(
      (await con.listPeople(admin, { status: "deleted" })).rows.map(
        (r) => r.username,
      ),
    ).toEqual(["cat"]);
    expect((await con.listPeople(admin, { status: "live" })).rows).toHaveLength(
      2,
    );
    // special characters are escaped, not used as a pattern
    expect((await con.listPeople(admin, { q: ".*" })).rows).toHaveLength(0);
    expect(
      (await con.listPeople(admin, { after: "garbage" })).notice,
    ).toBeTruthy();
  });

  it("shows a person's detail without any hash or token, with counts and sign in lines only", async () => {
    const { a, b, id } = await setup();
    await addEcho(b, id);
    const { recordAudit } = await import("./audit");
    await recordAudit({
      actor: { kind: "user", id: a },
      kind: "user.sign_in",
      subjectIds: [a],
      ip: "9.9.9.9",
    });
    await recordAudit({
      actor: { kind: "user", id: a },
      kind: "user.sign_in_failed",
      subjectIds: [a],
      ip: "9.9.9.9",
    });
    const detail = await con.getPerson(admin, a);
    expect(detail.counts).toMatchObject({ moments: 1, echoes: 0, circle: 1 });
    expect(detail.signIns.map((s) => s.ok)).toEqual([false, true]);
    const text = JSON.stringify(detail);
    expect(text).not.toContain("secret-hash");
    expect(text).not.toContain("9.9.9.9");
    expect(text).not.toMatch(/passwordHash|sessionVersion|token/i);
    expect(detail.email).toMatch(/@example\.com$/);
  });

  it("is NOT_FOUND for a pending account and for junk", async () => {
    const pending = await person("waiting", { pendingUntil: days(3) });
    await expect(con.getPerson(admin, pending)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(con.getPerson(admin, "junk")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("home (AC-2)", () => {
  it("counts live and lists what is close to purge, leaving account batch rows out", async () => {
    const { id } = await setup("Soon");
    const far = await setup("Far");
    await con.adminDelete(admin, "moment", id, "spam", "n");
    await con.adminDelete(admin, "moment", far.id, "spam", "n");
    await M.DeletedItem.updateOne(
      { sourceId: id },
      { $set: { purgeAfter: days(5) } },
    );
    // an archive row from an account delete never shows by itself
    const third = await setup("Batch");
    await con.adminDelete(admin, "moment", third.id, "spam", "n");
    await M.DeletedItem.updateOne(
      { sourceId: third.id },
      { $set: { purgeAfter: days(2), batchId: new Types.ObjectId() } },
    );
    await person("goner", { deletedAt: new Date(), purgeAfter: days(9) });
    await M.Invite.create({
      tokenHash: "h1",
      inviterId: new Types.ObjectId(),
      expiresAt: days(3),
    });
    await M.Invite.create({
      tokenHash: "h2",
      inviterId: new Types.ObjectId(),
      expiresAt: days(3),
      cancelledAt: new Date(),
    });

    const counts = await con.consoleCounts(admin);
    expect(counts).toMatchObject({
      moments: 0,
      echoes: 0,
      heldItems: 3,
      deletedPeople: 1,
      openInvites: 1,
    });
    const soon = await con.closeToPurge(admin);
    expect(soon.map((s) => s.label)).toEqual([
      expect.stringMatching(/^Moment by @/),
      "Account @goner",
    ]);
    expect(soon[0].daysLeft).toBe(5);
    expect(soon[0].id).toBe(id);
  });
});

describe("the console cannot edit (AC-13)", () => {
  const root = join(__dirname, "..", "..");
  const files = [
    join(__dirname, "admin-console.ts"),
    ...readdirSync(join(root, "app", "actions"))
      .filter((f) => /^admin.*\.ts$/.test(f) && !f.endsWith(".test.ts"))
      .map((f) => join(root, "app", "actions", f)),
    ...readdirSync(join(root, "components", "admin"))
      .filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"))
      .map((f) => join(root, "components", "admin", f)),
  ];
  const WRITE =
    /\.(create|insertMany|insertOne|updateOne|updateMany|updateById|findOneAndUpdate|findByIdAndUpdate|replaceOne|bulkWrite|deleteOne|deleteMany|findByIdAndDelete|findOneAndDelete|save)\(/;
  const ALLOWED_DATA = new Set([
    "archiveMoment",
    "archiveEcho",
    "restoreDeleted",
    "getDeleted",
    "searchAudit",
    "requireReason",
    "dayStart",
    "recordAudit",
  ]);

  it("calls no model write in the console data module, its actions or its components", () => {
    const hits: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (!file.endsWith("admin.ts") && WRITE.test(text)) hits.push(file);
    }
    // actions/admin.ts holds the sign in writers of spec 0022 and calls only their data functions, never a model
    expect(hits).toEqual([]);
  });

  it("imports only the allowed archive and audit functions from the data layer", () => {
    const source = readFileSync(join(__dirname, "admin-console.ts"), "utf8");
    const imported = [
      ...source.matchAll(
        /import\s*\{([^}]*)\}\s*from\s*"\.\/(retention|audit)"/g,
      ),
    ]
      .flatMap((m) =>
        m[1].split(",").map((s) => s.trim().replace(/^type\s+/, "")),
      )
      .filter(Boolean);
    expect(
      imported.filter((name) => /^[a-z]/.test(name) && !ALLOWED_DATA.has(name)),
    ).toEqual([]);
    expect(imported).toContain("archiveMoment");
    expect(retention.archiveMoment).toBeTypeOf("function");
  });
});

describe("every console page and action checks the admin first (AC-1)", () => {
  const root = join(__dirname, "..", "..");
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? walk(join(dir, entry.name))
        : [join(dir, entry.name)],
    );

  it("has verifyAdmin on every admin page except /admin itself, which keeps the session branch of spec 0022", () => {
    const pages = walk(join(root, "app", "admin")).filter((f) =>
      /page\.tsx$/.test(f),
    );
    const sub = pages.filter((f) => !/[\\/]admin[\\/]page\.tsx$/.test(f));
    expect(sub.length).toBeGreaterThanOrEqual(7);
    for (const file of sub) {
      const text = readFileSync(file, "utf8");
      const direct = text.includes("verifyAdmin(");
      const viaShared =
        /ItemsPage/.test(text) &&
        readFileSync(
          join(root, "components", "admin", "items-page.tsx"),
          "utf8",
        ).includes("verifyAdmin(");
      expect(direct || viaShared, file).toBe(true);
    }
    expect(
      readFileSync(join(root, "app", "admin", "page.tsx"), "utf8"),
    ).toContain("findAdminSession");
  });

  it("has assertGate and verifyAdmin in both console Server Actions", () => {
    const text = readFileSync(
      join(root, "app", "actions", "admin-console.ts"),
      "utf8",
    );
    const bodies = text.split(/export async function /).slice(1);
    expect(bodies).toHaveLength(2);
    for (const body of bodies) {
      expect(body).toContain("await assertGate()");
      expect(body).toContain("await verifyAdmin()");
    }
  });
});
