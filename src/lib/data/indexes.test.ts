import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Query } from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// AC-16: every list query the app runs must use an index. Rather than copy the filters here, this
// records each query the real functions send, then asks MongoDB for the plan of that exact query.

vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async () => undefined,
}));

let server: MongoMemoryServer;
let friends: typeof import("./friends");
let moments: typeof import("./moments");
let echoes: typeof import("./echoes");
let inbox: typeof import("./notifications");
let invites: typeof import("./invites");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"Moment" | "Keepsake" | "User" | "Friendship" | "Echo" | "Notification" | "Invite", mongoose.Model<any>>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the recorder only needs the generic query shape
type AnyQuery = Query<any, any> & { op?: string };
const captured: AnyQuery[] = [];
let explaining = false;
const realExec = Query.prototype.exec;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  friends = await import("./friends");
  moments = await import("./moments");
  echoes = await import("./echoes");
  inbox = await import("./notifications");
  invites = await import("./invites");
  M = {
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
    User: (await import("@/models/user")).User,
    Friendship: (await import("@/models/friendship")).Friendship,
    Echo: (await import("@/models/echo")).Echo,
    Notification: (await import("@/models/notification")).Notification,
    Invite: (await import("@/models/invite")).Invite,
  };
  await (await import("@/lib/db")).connectDb();
  await Promise.all(Object.values(M).map((m) => m.syncIndexes()));

  Query.prototype.exec = function (this: AnyQuery) {
    if (!explaining && (this.op === "find" || this.op === "findOne")) captured.push(this.clone());
    return realExec.call(this);
  } as typeof realExec;
}, 120_000);

afterAll(async () => {
  Query.prototype.exec = realExec;
  await mongoose.disconnect();
  await server?.stop();
});

async function person(username: string) {
  const user = await M.User.create({ username, displayName: username.toUpperCase(), passwordHash: "x" });
  return user._id.toString() as string;
}

/** Run `work`, then return the plan of every find the app sent while it ran, as readable text. */
async function plansFor(work: () => Promise<unknown>) {
  captured.length = 0;
  await work();
  explaining = true;
  try {
    const plans: { model: string; plan: string }[] = [];
    for (const query of captured) {
      const explained = await query.explain("queryPlanner");
      plans.push({ model: query.model.modelName, plan: JSON.stringify(explained) });
    }
    return plans;
  } finally {
    explaining = false;
  }
}

/** The models the list queries read must never be scanned end to end. */
function expectIndexed(plans: { model: string; plan: string }[], models: string[]) {
  const relevant = plans.filter((p) => models.includes(p.model));
  expect(relevant.length).toBeGreaterThan(0);
  for (const { model, plan } of relevant) {
    expect(plan, `${model} query scanned the whole collection`).not.toContain("COLLSCAN");
    expect(plan, `${model} query used no index`).toMatch(/IXSCAN|IDHACK/);
  }
}

describe("list queries use an index (AC-16)", () => {
  let me: string;
  let pal: string;
  let mentioned: string;
  let momentId: string;

  beforeAll(async () => {
    me = await person("indexer");
    pal = await person("palindex");
    await friends.requestFriend(me, pal);
    await friends.respondFriend(pal, me, true);
    momentId = moments.reserveMomentId();
    // A third person who is a friend of both authors, so an Echo can mention them.
    mentioned = await person("mentionee");
    for (const other of [me, pal]) {
      await friends.requestFriend(mentioned, other);
      await friends.respondFriend(other, mentioned, true);
    }
    await moments.pinMoment(me, { id: momentId, title: "Beach day", eventDate: "2019-07-14", companionIds: [pal] });
    const echoId = await echoes.reserveEchoId(pal, momentId);
    await echoes.addEcho(pal, { id: echoId, momentId, text: "I remember the rain", mentionIds: [mentioned] });
  });

  it("uses an index for the Hearth", async () => {
    expectIndexed(await plansFor(() => moments.listHearth(me)), ["Moment"]);
  });

  it("uses an index for a Lifeline, for yourself and for a friend", async () => {
    expectIndexed(await plansFor(() => moments.listLifeline(me, me)), ["Moment"]);
    expectIndexed(await plansFor(() => moments.listLifeline(me, pal)), ["Moment"]);
  });

  it("uses an index for the Mentioned in list", async () => {
    expectIndexed(await plansFor(() => echoes.listMentionedIn(mentioned)), ["Echo"]);
  });

  it("uses an index for a Moment, its Echo list and its Keepsakes", async () => {
    expectIndexed(await plansFor(() => moments.getMoment(me, momentId)), ["Moment", "Echo", "Keepsake"]);
  });

  it("uses an index for the friend list and the pending requests", async () => {
    expectIndexed(await plansFor(() => friends.listFriends(me)), ["Friendship"]);
    expectIndexed(await plansFor(() => friends.listRequests(me)), ["Friendship"]);
  });

  // Counts are not recorded by the plan recorder; they read the same indexes as these finds.
  it("uses an index for the status check and open invites (spec 0005)", async () => {
    expectIndexed(await plansFor(() => friends.friendStatusWith(me, pal)), ["Friendship"]);
    await invites.createInvite(me);
    expectIndexed(await plansFor(() => invites.listOpenInvites(me)), ["Invite"]);
  });

  it("uses an index for the notification inbox", async () => {
    expectIndexed(await plansFor(() => inbox.listNotifications(me)), ["Notification"]);
    expectIndexed(await plansFor(() => inbox.listNotifications(pal)), ["Notification"]);
  });

  it("uses an index when deleting an Echo finds its Keepsakes by echo id (AC-10)", async () => {
    const echoId = await echoes.reserveEchoId(pal, momentId);
    await echoes.addEcho(pal, { id: echoId, momentId, text: "Second memory" });
    const plans = await plansFor(() => echoes.deleteEcho(pal, echoId));
    expectIndexed(plans, ["Keepsake"]);
  });
});
