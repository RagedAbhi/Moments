import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Design test (album look): the search screen's data. Storage is faked; photo links are not under test here.
vi.mock("@/lib/storage", () => ({
  objectSize: async () => null,
  deleteObjects: async () => {},
  signedPhotoUrl: async (key: string) => `https://photos.test/${key}`,
}));

let server: MongoMemoryServer;
let search: typeof import("./search");
let models: {
  Moment: typeof import("@/models/moment").Moment;
  Echo: typeof import("@/models/echo").Echo;
  User: typeof import("@/models/user").User;
  Friendship: typeof import("@/models/friendship").Friendship;
};

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  search = await import("./search");
  const { Moment } = await import("@/models/moment");
  const { Echo } = await import("@/models/echo");
  const { User } = await import("@/models/user");
  const { Friendship } = await import("@/models/friendship");
  models = { Moment, Echo, User, Friendship };
  await (await import("@/lib/db")).connectDb();
  await Promise.all([Moment.syncIndexes(), Echo.syncIndexes(), User.syncIndexes()]);
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  await Promise.all([
    models.Moment.deleteMany({}),
    models.Echo.deleteMany({}),
    models.User.deleteMany({}),
    models.Friendship.deleteMany({}),
  ]);
});

async function person(username: string, displayName = username.toUpperCase()) {
  const user = await models.User.create({ username, displayName, passwordHash: "x" });
  return user._id;
}

async function moment(
  author: Types.ObjectId,
  fields: { title: string; eventDate: string; story?: string; place?: string },
  companions: Types.ObjectId[] = [],
) {
  const [y, m = "1", d = "1"] = fields.eventDate.split("-");
  const doc = await models.Moment.create({
    ...fields,
    eventSortKey: new Date(Date.UTC(Number(y), Number(m) - 1, Number(d))),
    authorId: author,
    companionIds: [author, ...companions],
  });
  return doc._id.toString();
}

describe("searchAll", () => {
  it("matches the start of a word in the title or caption, not the middle", async () => {
    const me = await person("kunal");
    const id = await moment(me, {
      title: "Anaya's first wedding",
      eventDate: "2026-11-24",
      story: "She danced all night",
    });

    const byTitle = await search.searchAll(me.toString(), "wed");
    expect(byTitle.moments.map((m) => m.id)).toEqual([id]);
    const byStory = await search.searchAll(me.toString(), "danc");
    expect(byStory.moments.map((m) => m.id)).toEqual([id]);
    const middle = await search.searchAll(me.toString(), "dding");
    expect(middle.moments).toEqual([]);
  });

  it("lists matching places with how many of your Moments are there", async () => {
    const me = await person("kunal");
    await moment(me, { title: "Wedding", eventDate: "2026-11-24", place: "Napasar" });
    await moment(me, { title: "Holi", eventDate: "2026-03-14", place: "Napasar" });
    await moment(me, { title: "Sunset", eventDate: "2026-11-23", place: "Bikaner" });

    const result = await search.searchAll(me.toString(), "nap");
    expect(result.places).toEqual([{ name: "Napasar", count: 2 }]);
    expect(result.moments.map((m) => m.title)).toEqual(["Wedding", "Holi"]);
  });

  it("understands a month name and a year, newest first", async () => {
    const me = await person("kunal");
    await moment(me, { title: "Wedding", eventDate: "2026-11-24" });
    await moment(me, { title: "Diwali", eventDate: "2025-11-01" });
    await moment(me, { title: "Holi", eventDate: "2026-03-14" });
    await moment(me, { title: "Old trip", eventDate: "2026" });

    const nov = await search.searchAll(me.toString(), "november");
    expect(nov.moments.map((m) => m.title)).toEqual(["Wedding", "Diwali"]);
    const nov2026 = await search.searchAll(me.toString(), "nov 2026");
    expect(nov2026.moments.map((m) => m.title)).toEqual(["Wedding"]);
    const year = await search.searchAll(me.toString(), "2026");
    expect(year.moments.map((m) => m.title).sort()).toEqual(["Holi", "Old trip", "Wedding"]);
  });

  it("finds a Moment through an Echo and says who wrote it", async () => {
    const me = await person("kunal");
    const priya = await person("priya", "Priya");
    const id = await moment(me, { title: "Wedding", eventDate: "2026-11-24" }, [priya]);
    await models.Echo.create({
      momentId: new Types.ObjectId(id),
      authorId: priya,
      text: "The mehndi lasted two weeks",
    });

    const result = await search.searchAll(me.toString(), "mehndi");
    expect(result.moments).toHaveLength(1);
    expect(result.moments[0]).toMatchObject({
      id,
      echo: { author: "Priya", text: "The mehndi lasted two weeks" },
    });
  });

  it("never returns a Moment you are not a Companion of", async () => {
    const me = await person("kunal");
    const other = await person("rohan");
    await moment(other, { title: "Secret wedding", eventDate: "2026-11-24", place: "Napasar" });

    const result = await search.searchAll(me.toString(), "wedding");
    expect(result.moments).toEqual([]);
    const places = await search.searchAll(me.toString(), "nap");
    expect(places.places).toEqual([]);
  });

  it("finds people by the start of their username, never yourself", async () => {
    const me = await person("kunal");
    await person("napur");
    const result = await search.searchAll(me.toString(), "nap");
    expect(result.people.map((p) => p.username)).toEqual(["napur"]);
    const self = await search.searchAll(me.toString(), "kun");
    expect(self.people).toEqual([]);
  });

  it("returns nothing for less than 2 characters", async () => {
    const me = await person("kunal");
    await moment(me, { title: "Wedding", eventDate: "2026-11-24" });
    expect(await search.searchAll(me.toString(), "w")).toEqual({
      moments: [],
      places: [],
      people: [],
    });
  });
});
