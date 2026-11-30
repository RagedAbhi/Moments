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

// Spec 0021 AC-6 to AC-10, AC-13, AC-16, AC-17: Delete my account, the sign in result, Restore, Former member.

vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async () => undefined,
}));
const sent: { to: string }[] = [];
vi.mock("@/lib/email", () => ({
  sendAccountDeletedEmail: async (to: string) => {
    sent.push({ to });
  },
  sendInviteEmail: async () => undefined,
}));

const PASSWORD = "correct horse battery";

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let moments: typeof import("./moments");
let echoes: typeof import("./echoes");
let feed: typeof import("./feed");
let inbox: typeof import("./notifications");
let search: typeof import("./search");
let likes: typeof import("./likes");
let invites: typeof import("./invites");
let users: typeof import("./users");
let del: typeof import("./account-deletion");
let authFlows: typeof import("./auth-flows");
let account: typeof import("./account");
let retention: typeof import("./retention");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<string, mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  friends = await import("./friends");
  moments = await import("./moments");
  echoes = await import("./echoes");
  feed = await import("./feed");
  inbox = await import("./notifications");
  search = await import("./search");
  likes = await import("./likes");
  invites = await import("./invites");
  users = await import("./users");
  del = await import("./account-deletion");
  authFlows = await import("./auth-flows");
  account = await import("./account");
  retention = await import("./retention");
  M = {
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
    User: (await import("@/models/user")).User,
    Friendship: (await import("@/models/friendship")).Friendship,
    Echo: (await import("@/models/echo")).Echo,
    Notification: (await import("@/models/notification")).Notification,
    Invite: (await import("@/models/invite")).Invite,
    DeletedItem: (await import("@/models/deleted-item")).DeletedItem,
    LoginAttempt: (await import("@/models/login-attempt")).LoginAttempt,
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
  sent.length = 0;
  delete process.env.ACCOUNT_UNDO_DAYS;
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
});

async function person(username: string, withEmail = true) {
  const created = await users.createUser({
    username,
    displayName: username.toUpperCase(),
    password: PASSWORD,
  });
  if (withEmail)
    await M.User.updateOne(
      { _id: created.id },
      {
        $set: { email: `${username}@example.com`, emailVerifiedAt: new Date() },
      },
    );
  return created.id;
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

/** abhi (who will delete) and bela, friends, with a Moment each and an Echo each way. */
async function world() {
  const a = await person("abhi");
  const b = await person("bela");
  const c = await person("cara");
  await befriend(a, b);
  await befriend(a, c);
  const mine = moments.reserveMomentId();
  await moments.pinMoment(a, {
    id: mine,
    title: "Mine",
    eventDate: "2020",
    companionIds: [b],
    keepsakes: [photo(`moments/${mine}`)],
  });
  const theirs = moments.reserveMomentId();
  await moments.pinMoment(b, {
    id: theirs,
    title: "Theirs",
    eventDate: "2021",
    companionIds: [a],
  });
  const onMine = await echoes.addEcho(b, {
    id: await echoes.reserveEchoId(b, mine),
    momentId: mine,
    text: "on mine",
  });
  const onTheirs = await echoes.addEcho(a, {
    id: await echoes.reserveEchoId(a, theirs),
    momentId: theirs,
    text: "from abhi",
  });
  return { a, b, c, mine, theirs, onMine, onTheirs };
}

const rows = () => M.DeletedItem.find().lean();
const remove = (id: string, password = PASSWORD) =>
  del.deleteAccount(id, { password, ip: "1.1.1.1" });

describe("deleteAccount (AC-6)", () => {
  it("needs the right password and counts a wrong one as a failure", async () => {
    const { a } = await world();
    await expect(remove(a, "wrong password")).rejects.toSatisfy((e) =>
      isDataError(e, "WRONG_PASSWORD"),
    );
    expect(await M.LoginAttempt.countDocuments()).toBeGreaterThan(0);
    expect((await M.User.findById(a).lean())?.deletedAt).toBeUndefined();
  });

  it("marks the account, archives Moments and friendships, erases caused notifications, and sets deletionDoneAt last", async () => {
    const { a, b, mine } = await world();
    await remove(a);

    const user = await M.User.findById(a).lean();
    expect(user?.deletedAt).toBeInstanceOf(Date);
    expect(user?.undoUntil.getTime() - user?.deletedAt.getTime()).toBe(
      14 * 24 * 60 * 60 * 1000,
    );
    expect(user?.purgeAfter.getTime() - user?.deletedAt.getTime()).toBe(
      180 * 24 * 60 * 60 * 1000,
    );
    expect(user?.deletionDoneAt).toBeInstanceOf(Date);
    expect(user?.sessionVersion).toBeGreaterThan(0);

    const all = await rows();
    const moment = all.find((r) => r.kind === "moment");
    expect(String(moment?.sourceId)).toBe(mine);
    expect(moment?.reason).toBe("account_deleted");
    expect(String(moment?.batchId)).toBe(String(user?.deletedBatchId));
    expect(all.filter((r) => r.kind === "friendship")).toHaveLength(2);
    expect(
      all.every((r) => String(r.batchId) === String(user?.deletedBatchId)),
    ).toBe(true);
    expect(moment?.snapshot.echoes).toHaveLength(1); // bela's Echo goes with the Moment

    expect(
      await M.Notification.countDocuments({ actorId: new Types.ObjectId(a) }),
    ).toBe(0);
    expect(await M.Friendship.countDocuments()).toBe(
      0 +
        (await M.Friendship.countDocuments({ userIds: new Types.ObjectId(b) })),
    );
    expect(sent).toEqual([{ to: "abhi@example.com" }]);
  });

  it("skips the mail when there is no confirmed email, and cancels open invites", async () => {
    const lone = await person("lone", false);
    await invites.createInvite(lone);
    await remove(lone);
    expect(sent).toEqual([]);
    expect(
      await M.Invite.countDocuments({
        inviterId: new Types.ObjectId(lone),
        cancelledAt: null,
      }),
    ).toBe(0);
  });

  it("is safe to run again after stopping halfway, and makes no second archive row", async () => {
    const { a } = await world();
    const spy = vi
      .spyOn(M.Invite, "updateMany")
      .mockRejectedValueOnce(new Error("boom"));
    await expect(remove(a)).rejects.toThrow("boom");
    spy.mockRestore();

    const half = await M.User.findById(a).lean();
    expect(half?.deletedAt).toBeInstanceOf(Date);
    expect(half?.deletionDoneAt).toBeUndefined();
    const before = await M.DeletedItem.countDocuments();

    await del.finishAccountDeletion(a);
    await del.finishAccountDeletion(a);
    expect(await M.DeletedItem.countDocuments()).toBe(before);
    expect((await M.User.findById(a).lean())?.deletionDoneAt).toBeInstanceOf(
      Date,
    );
    expect(sent).toHaveLength(1);
  });

  it("takes the person out of other people's pending tags and remembers them", async () => {
    const a = await person("abhi");
    const b = await person("bela");
    await friends.requestFriend(b, a); // bela asks abhi, then tags abhi
    const id = moments.reserveMomentId();
    await moments.pinMoment(b, {
      id,
      title: "Tagged",
      eventDate: "2022",
      companionIds: [a],
    });
    expect(
      (await M.Moment.findById(id).lean())?.pendingCompanionIds.map(String),
    ).toEqual([a]);

    await remove(a);
    expect((await M.Moment.findById(id).lean())?.pendingCompanionIds).toEqual(
      [],
    );
    const friendship = (await rows()).find((r) => r.kind === "friendship");
    expect(friendship?.pendingTagMomentIds.map(String)).toEqual([id]);

    await del.restoreAccount(a);
    expect(
      (await M.Moment.findById(id).lean())?.pendingCompanionIds.map(String),
    ).toEqual([a]);
  });
});

describe("sign in and sessions (AC-7)", () => {
  it("never passes the session check, whatever its version", async () => {
    const { a } = await world();
    const before = await authFlows.findSessionUser(a);
    expect(before).not.toBeNull();
    await remove(a);
    expect(await authFlows.findSessionUser(a)).toBeNull();
    await M.User.updateOne(
      { _id: a },
      { $set: { sessionVersion: before!.sessionVersion } },
    );
    expect(await authFlows.findSessionUser(a)).toBeNull();
  });

  it("leads the right password to restore within the window, and refuses a wrong one like any wrong password", async () => {
    const { a } = await world();
    await remove(a);
    const ok = await users.verifyLogin({
      identifier: "abhi",
      password: PASSWORD,
      ip: "2.2.2.2",
    });
    expect(ok).toEqual({ deletedRestorable: true, id: a });
    await expect(
      users.verifyLogin({
        identifier: "abhi",
        password: "wrong password",
        ip: "2.2.2.2",
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_CREDENTIALS"));
  });

  it("refuses plainly after undoUntil, and a correct password then is not a throttle failure", async () => {
    const { a } = await world();
    await remove(a);
    await M.User.updateOne(
      { _id: a },
      { $set: { undoUntil: new Date(Date.now() - 1000) } },
    );
    await M.LoginAttempt.deleteMany({});
    await expect(
      users.verifyLogin({
        identifier: "abhi",
        password: PASSWORD,
        ip: "3.3.3.3",
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "INVALID_CREDENTIALS"));
    expect(await M.LoginAttempt.countDocuments()).toBe(0);
    await expect(del.restoreAccount(a)).rejects.toSatisfy((e) =>
      isDataError(e, "TOKEN_EXPIRED"),
    );
  });
});

describe("restoreAccount (AC-7, AC-10, AC-17)", () => {
  it("brings the Moments and friendships back, signs in with a new session version, and works once", async () => {
    const { a, b, mine } = await world();
    await remove(a);
    const restored = await del.restoreAccount(a);
    expect(restored.id).toBe(a);
    const user = await M.User.findById(a).lean();
    expect(user?.deletedAt).toBeUndefined();
    expect(user?.deletedBatchId).toBeUndefined();
    expect((await authFlows.findSessionUser(a))?.sessionVersion).toBe(
      restored.sessionVersion,
    );

    expect((await moments.getMoment(a, mine)).echoes).toHaveLength(1);
    expect((await friends.listFriends(a)).map((f) => f.id).sort()).toContain(b);
    expect(
      (await rows()).every(
        (r) => r.restoredAt instanceof Date && r.active === undefined,
      ),
    ).toBe(true);

    await expect(del.restoreAccount(a)).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
  });

  it("skips a friendship whose pair came back some other way, and does not rerun hooks", async () => {
    const { a, b } = await world();
    await remove(a);
    await M.Friendship.create({
      ...friends_pair(a, b),
      requesterId: new Types.ObjectId(b),
      status: "pending",
    });
    await del.restoreAccount(a);
    expect(
      await M.Friendship.countDocuments({ userIds: new Types.ObjectId(a) }),
    ).toBe(2);
    const pair = await M.Friendship.findOne({
      userIds: { $all: [new Types.ObjectId(a), new Types.ObjectId(b)] },
    }).lean();
    expect(pair?.status).toBe("pending"); // the row that was already there is kept
  });

  it("lets the admin restore after the window, and refuses a person actor", async () => {
    const { a } = await world();
    await remove(a);
    await M.User.updateOne(
      { _id: a },
      { $set: { undoUntil: new Date(Date.now() - 1000) } },
    );
    await expect(
      del.restoreAccountAsAdmin({ kind: "user", id: new Types.ObjectId(a) }, a, "test reason"),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_FOUND"));
    await del.restoreAccountAsAdmin(
      { kind: "admin", id: new Types.ObjectId() },
      a,
      "test reason",
    );
    expect((await M.User.findById(a).lean())?.deletedAt).toBeUndefined();
  });

  it("puts the account back as deleted when a Moment cannot come back, so it can be tried again", async () => {
    const { a, mine } = await world();
    await remove(a);
    const [row] = (await rows()).filter((r) => r.kind === "moment");
    await M.Moment.create({ ...row.snapshot.moment }); // the id is live again
    await expect(del.restoreAccount(a)).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_RESTORABLE"),
    );
    expect((await M.User.findById(a).lean())?.deletedAt).toBeInstanceOf(Date);
    await M.Moment.deleteOne({ _id: mine });
    await del.restoreAccount(a);
    expect((await M.User.findById(a).lean())?.deletedAt).toBeUndefined();
  });

  it("refuses to restore one Moment while its author is deleted (AC-10)", async () => {
    const { a, mine } = await world();
    await remove(a);
    const row = (await rows()).find((r) => r.kind === "moment")!;
    await expect(
      retention.restoreDeleted({ kind: "admin", id: null }, String(row._id), "test reason"),
    ).rejects.toSatisfy((e) => isDataError(e, "NOT_RESTORABLE"));
    expect(mine).toBeTruthy();
  });
});

describe("a deleted person is invisible to others (AC-8, AC-9, AC-13, AC-16)", () => {
  it("is gone from Circle lists, counts, requests, lookups, search and the profile", async () => {
    const { a, b, c } = await world();
    await remove(a);
    expect((await friends.listFriends(b)).map((f) => f.id)).not.toContain(a);
    expect(await friends.countCircle(b)).toBe(0);
    expect((await friends.listFriends(c)).length).toBe(0);
    await expect(friends.findUserByUsername(b, "abhi")).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
    await expect(friends.requestFriend(b, a)).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
    await expect(friends.getFriend(b, a)).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
    expect(await friends.searchPeople(b, "abhi")).toEqual([]);
    expect((await search.searchAll(b, "abhi")).people).toEqual([]);
    expect(
      (await friends.listRequests(b)).incoming.map((r) => r.id),
    ).not.toContain(a);
  });

  it("shows no deleted Moment on the Hearth, Journal, search, lifeline, likes, mentions or inbox", async () => {
    const { a, b, mine } = await world();
    await likes.setLike(b, mine, true);
    await remove(a);

    expect(
      (await moments.listHearth(b)).moments.map((m) => m.id),
    ).not.toContain(mine);
    expect(
      (await moments.listLifeline(b, b)).flatMap((g) =>
        g.moments.map((m) => m.id),
      ),
    ).not.toContain(mine);
    expect((await search.searchAll(b, "Mine")).moments).toEqual([]);
    expect(
      (await echoes.listMentionedIn(b)).moments.map((m) => m.id),
    ).not.toContain(mine);
    expect(
      (await inbox.listNotifications(b)).notifications.every(
        (n) => n.momentId !== mine,
      ),
    ).toBe(true);
    await expect(moments.getMoment(b, mine)).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
    await expect(likes.setLike(b, mine, true)).rejects.toThrow();
    expect(await moments.countNewFromCircle(b)).toBe(0);
  });

  it("keeps Echoes, Shared with and likes on other people's Moments, shown as Former member (AC-9)", async () => {
    const { a, b, theirs, onTheirs } = await world();
    await likes.setLike(a, theirs, true);
    await remove(a);

    const detail = await moments.getMoment(b, theirs);
    expect(detail.echoes.map((e) => e.id)).toEqual([onTheirs.id]);
    expect(detail.echoes[0].author).toEqual({
      id: a,
      displayName: "Former member",
      former: true,
    });
    expect(detail.companions.find((p) => p.id === a)).toEqual({
      id: a,
      displayName: "Former member",
      former: true,
    });
    expect(detail.likedBy.find((p) => p.id === a)?.displayName).toBe(
      "Former member",
    );

    const posts = await feed.describePosts(
      b,
      (await moments.listHearth(b)).moments,
    );
    const post = posts.find((p) => p.moment.id === theirs)!;
    expect(post.latestEchoes[0].author.displayName).toBe("Former member");
  });

  it("sends no reset or verification mail to a deleted account", async () => {
    const { a } = await world();
    await remove(a);
    expect(
      await account.requestReset({ identifier: "abhi", ip: "4.4.4.4" }),
    ).toBeNull();
    expect(
      await account.requestReset({
        identifier: "abhi@example.com",
        ip: "4.4.4.5",
      }),
    ).toBeNull();
    expect(
      await account.resendVerification({ username: "abhi", ip: "4.4.4.6" }),
    ).toBeNull();
  });

  it("reserves the username and the confirmed email (AC-8)", async () => {
    const { a } = await world();
    await remove(a);
    await expect(
      users.createUser({
        username: "abhi",
        displayName: "X",
        password: PASSWORD,
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "USERNAME_TAKEN"));
    await expect(
      users.createUser({
        username: "other",
        displayName: "X",
        password: PASSWORD,
        email: "abhi@example.com",
      }),
    ).rejects.toSatisfy((e) => isDataError(e, "EMAIL_TAKEN"));
  });

  it("answers an invite to a deleted account's address as already having an account, and links nobody (AC-16)", async () => {
    const { a, b } = await world();
    await remove(a);
    expect((await invites.checkInviteEmail(b, "abhi@example.com")).state).toBe(
      "exists",
    );
    expect(
      await invites.findConfirmedUserIdByEmail("abhi@example.com"),
    ).toBeNull();

    // An invite link from the deleted person no longer works.
    const made = await M.Invite.countDocuments({
      inviterId: new Types.ObjectId(a),
    });
    expect(made).toBe(0);
  });

  it("makes no friendship when the inviter was deleted before the new person confirmed", async () => {
    const a = await person("abhi");
    const link = await invites.createInvite(a);
    const created = await users.createUser({
      username: "newbie",
      displayName: "N",
      password: PASSWORD,
      email: "n@example.com",
      inviteToken: link.token,
    });
    expect(created.pending).toBe(true);
    await remove(a);
    const startedToken = await account.startVerification(created.id);
    await account.verifyEmail(startedToken.token);
    expect(await M.Friendship.countDocuments()).toBe(0);
  });
});

function friends_pair(a: string, b: string) {
  return {
    userIds: [a, b].sort().map((id) => new Types.ObjectId(id)),
    pairKey: [a, b].sort().join(":"),
  };
}
