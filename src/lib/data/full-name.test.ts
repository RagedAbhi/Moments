import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDataError } from "./errors";

// Spec 0027: full name at sign up, a generated username, sign in by email or username, and search by any part of a name.
// Real in memory MongoDB so the unique username index and the lookups are exercised.
let server: MongoMemoryServer;
let users: typeof import("./users");
let friends: typeof import("./friends");
let User: typeof import("@/models/user").User;
let LoginAttempt: typeof import("@/models/login-attempt").LoginAttempt;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  users = await import("./users");
  friends = await import("./friends");
  User = (await import("@/models/user")).User;
  LoginAttempt = (await import("@/models/login-attempt")).LoginAttempt;
  await (await import("@/lib/db")).connectDb();
  await Promise.all([User.syncIndexes(), LoginAttempt.syncIndexes()]);
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), LoginAttempt.deleteMany({})]);
});

const password = "correct horse battery";
const signUp = (fullName: string, over: Record<string, unknown> = {}) =>
  users.createUser({ fullName, displayName: "Nick", password, ...over });

describe("a username made from the full name (AC-2, AC-3, AC-4)", () => {
  it("makes abhilash_khadanga and stores the full name", async () => {
    const made = await signUp("Abhilash Khadanga");
    expect(made.username).toBe("abhilash_khadanga");
    const row = await User.findById(made.id).lean();
    expect(row?.fullName).toBe("Abhilash Khadanga");
  });

  it("adds a number when taken, even for a deleted account", async () => {
    const first = await signUp("Sam Rao");
    expect((await signUp("Sam Rao")).username).toBe("sam_rao2");
    await User.updateOne({ _id: first.id }, { $set: { deletedAt: new Date() } });
    expect((await signUp("Sam Rao")).username).toBe("sam_rao3");
  });

  it("never gives a reserved name as is", async () => {
    expect((await signUp("Admin")).username).toBe("admin2");
    expect((await signUp("Support")).username).toBe("support2");
  });

  it("falls back to the display name, then member, with no underscore padding", async () => {
    expect((await signUp("!!!", { displayName: "Jo Lee" })).username).toBe("jo_lee");
    expect((await signUp("!!!", { displayName: "??" })).username).toBe("member");
    expect((await signUp("Al", { displayName: "Alex" })).username).toBe("alex");
  });

  it("gives up with USERNAME_UNAVAILABLE after 12 tries and creates nothing", async () => {
    await User.create({ username: "zed", displayName: "z", passwordHash: "x" });
    for (const n of [2, 3, 4, 5]) await User.create({ username: `zed${n}`, displayName: "z", passwordHash: "x" });
    // Random four digit endings cannot be filled in advance, so fill the whole range the seventh try would pick from.
    const docs = Array.from({ length: 9000 }, (_, i) => ({ username: `zed${1000 + i}`, displayName: "z", passwordHash: "x" }));
    await User.insertMany(docs);
    const before = await User.countDocuments();
    await expect(signUp("Zed")).rejects.toSatisfy((e) => isDataError(e, "USERNAME_UNAVAILABLE"));
    expect(await User.countDocuments()).toBe(before);
  });

  it("refuses an invalid full name with its own code", async () => {
    await expect(signUp("   ")).rejects.toSatisfy((e) => isDataError(e, "INVALID_FULL_NAME"));
    await expect(signUp("x".repeat(61))).rejects.toSatisfy((e) => isDataError(e, "INVALID_FULL_NAME"));
  });
});

describe("sign in by email or username (AC-7, AC-8)", () => {
  async function confirmed(fullName: string, email: string) {
    const made = await signUp(fullName, { email });
    await User.updateOne(
      { _id: made.id },
      { $set: { emailVerifiedAt: new Date() }, $unset: { pendingUntil: 1 } },
    );
    return made;
  }

  it("accepts a confirmed email, a username, and a username with a leading @", async () => {
    const made = await confirmed("Sam Rao", "Sam@Example.com");
    for (const identifier of ["sam@example.com", " SAM@example.com ", "sam_rao", "@sam_rao"]) {
      const result = await users.verifyLogin({ identifier, password, ip: "1.1.1.1" });
      expect(result.id).toBe(made.id);
    }
  });

  it("never matches a pending account by email, and refuses plainly", async () => {
    await signUp("Pat Doe", { email: "pat@example.com" });
    await expect(users.verifyLogin({ identifier: "pat@example.com", password, ip: "2.2.2.2" })).rejects.toSatisfy((e) =>
      isDataError(e, "INVALID_CREDENTIALS"),
    );
    // by username it still reaches the pending result
    expect(await users.verifyLogin({ identifier: "pat_doe", password, ip: "2.2.2.2" })).toMatchObject({ pending: true });
  });

  it("shares one guess budget between an email and the username of the same account", async () => {
    await confirmed("Kim Lee", "kim@example.com");
    const wrong = "wrong password!";
    for (let i = 0; i < 3; i++) {
      await users.verifyLogin({ identifier: "kim@example.com", password: wrong, ip: `3.3.3.${i}` }).catch(() => undefined);
    }
    for (let i = 3; i < 5; i++) {
      await users.verifyLogin({ identifier: "kim_lee", password: wrong, ip: `3.3.3.${i}` }).catch(() => undefined);
    }
    // five failures in all, so even the right password is now refused as throttled
    await expect(users.verifyLogin({ identifier: "kim_lee", password, ip: "3.3.3.9" })).rejects.toSatisfy((e) =>
      isDataError(e, "THROTTLED"),
    );
  });
});

describe("search by any part of a name (AC-10, AC-11, AC-12, AC-14)", () => {
  async function seed() {
    const viewer = await signUp("View Er");
    const target = await signUp("Abhilash Khadanga", { displayName: "Abhi" });
    return { viewer: viewer.id, target: target.id };
  }
  const ids = (list: { id: string }[]) => list.map((p) => p.id);

  it("finds a person by a word inside the full name, in any order", async () => {
    const { viewer, target } = await seed();
    for (const q of ["khad", "abhi kha", "kha abhi", "LASH", "@abhilash"]) {
      expect(ids(await friends.searchPeople(viewer, q))).toContain(target);
    }
  });

  it("needs every word to match, and ranks names that start with the text first", async () => {
    const { viewer, target } = await seed();
    expect(await friends.searchPeople(viewer, "abhi zzz")).toEqual([]);
    const inside = await signUp("Xx Rabhi", { displayName: "Rabhi" });
    const found = ids(await friends.searchPeople(viewer, "abhi"));
    expect(found.indexOf(target)).toBeLessThan(found.indexOf(inside.id));
  });

  it("never returns the viewer, a pending account, a deleted account, or the full name", async () => {
    const { viewer, target } = await seed();
    const pending = await signUp("Abhi Pending", { email: "p@example.com" });
    const gone = await signUp("Abhi Gone");
    await User.updateOne({ _id: gone.id }, { $set: { deletedAt: new Date() } });
    await User.updateOne({ _id: target }, { $unset: { pendingUntil: 1 } });
    const found = await friends.searchPeople(viewer, "abhi");
    expect(ids(found)).toContain(target);
    expect(ids(found)).not.toContain(pending.id);
    expect(ids(found)).not.toContain(gone.id);
    expect(ids(found)).not.toContain(viewer);
    expect(JSON.stringify(found)).not.toContain("Khadanga");
  });

  it("treats typed characters as text, not as a pattern", async () => {
    const { viewer } = await seed();
    for (const q of ["(", ".*", "[a-", "a\\", "^abhi$"]) {
      await expect(friends.searchPeople(viewer, q)).resolves.toEqual([]);
    }
  });

  it("finds an older account with no full name by display name", async () => {
    const { viewer } = await seed();
    const old = await User.create({ username: "oldtimer", displayName: "Grandpa Joe", passwordHash: "x" });
    expect(ids(await friends.searchPeople(viewer, "grand"))).toContain(old._id.toString());
  });
});

describe("Edit profile names (AC-5, AC-9, AC-13)", () => {
  it("adds a full name, keeps the username, and cannot clear it once set", async () => {
    const old = await User.create({ username: "oldtimer", displayName: "Joe", passwordHash: "x" });
    const id = old._id.toString();
    expect(await users.getOwnFullName(id)).toBe("");
    expect(await users.changeProfileNames(id, { displayName: "Joe", fullName: "" })).toEqual({ displayName: "Joe" });
    await users.changeProfileNames(id, { displayName: "Joey", fullName: "  Joseph Smith " });
    expect(await users.getOwnFullName(id)).toBe("Joseph Smith");
    await expect(users.changeProfileNames(id, { displayName: "Joey", fullName: "" })).rejects.toSatisfy((e) =>
      isDataError(e, "INVALID_FULL_NAME"),
    );
    const row = await User.findById(id).lean();
    expect(row?.username).toBe("oldtimer");
    expect(row?.displayName).toBe("Joey");
  });

  it("refuses a bad full name and leaves the display name unchanged", async () => {
    const made = await signUp("Sam Rao");
    await expect(users.changeProfileNames(made.id, { displayName: "Changed", fullName: "x".repeat(61) })).rejects.toSatisfy(
      (e) => isDataError(e, "INVALID_FULL_NAME"),
    );
    expect((await User.findById(made.id).lean())?.displayName).toBe("Nick");
  });
});
