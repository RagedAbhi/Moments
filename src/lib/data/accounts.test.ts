import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDataError } from "./errors";

// Runs against a real (in memory) MongoDB so the unique and TTL indexes are exercised.
let server: MongoMemoryServer;
let users: typeof import("./users");
let models: { User: typeof import("@/models/user").User; LoginAttempt: typeof import("@/models/login-attempt").LoginAttempt };

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  users = await import("./users");
  const { User } = await import("@/models/user");
  const { LoginAttempt } = await import("@/models/login-attempt");
  models = { User, LoginAttempt };
  await (await import("@/lib/db")).connectDb();
  await Promise.all([User.syncIndexes(), LoginAttempt.syncIndexes()]);
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  await Promise.all([models.User.deleteMany({}), models.LoginAttempt.deleteMany({})]);
});

const sample = { username: "Abhi_01", displayName: "Abhi", password: "correct horse battery" };

describe("createUser (AC-1, AC-14)", () => {
  it("creates an account with a lowercase username and a hashed password", async () => {
    const created = await users.createUser(sample);
    const row = await models.User.findById(created.id).lean();
    expect(row?.username).toBe("abhi_01");
    expect(row?.sessionVersion).toBe(0);
    expect(row?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(row)).not.toContain(sample.password);
  });

  it("refuses the same username in any casing", async () => {
    await users.createUser(sample);
    await expect(users.createUser({ ...sample, username: "ABHI_01" })).rejects.toSatisfy((e) =>
      isDataError(e, "USERNAME_TAKEN"),
    );
    expect(await models.User.countDocuments()).toBe(1);
  });

  it("refuses bad fields and creates nothing", async () => {
    await expect(users.createUser({ ...sample, username: "no" })).rejects.toSatisfy((e) =>
      isDataError(e, "INVALID_USERNAME"),
    );
    await expect(users.createUser({ ...sample, displayName: " " })).rejects.toSatisfy((e) =>
      isDataError(e, "INVALID_DISPLAY_NAME"),
    );
    await expect(users.createUser({ ...sample, password: "short" })).rejects.toSatisfy((e) =>
      isDataError(e, "INVALID_PASSWORD"),
    );
    expect(await models.User.countDocuments()).toBe(0);
  });

  it("does not collide on email when people have none", async () => {
    await users.createUser(sample);
    await expect(users.createUser({ ...sample, username: "second" })).resolves.toBeTruthy();
  });
});

describe("verifyLogin (AC-13)", () => {
  const login = (password: string, ip = "1.1.1.1", username = "abhi_01") => users.verifyLogin({ identifier: username, password, ip });

  it("signs in with any username casing and sets lastSeenAt", async () => {
    const created = await users.createUser(sample);
    const result = await users.verifyLogin({ identifier: "ABHI_01", password: sample.password, ip: "1.1.1.1" });
    expect(result.id).toBe(created.id);
    expect((await models.User.findById(created.id).lean())?.lastSeenAt).toBeInstanceOf(Date);
  });

  it("gives the same error for a wrong password and an unknown username", async () => {
    await users.createUser(sample);
    const wrongPassword = await login("nope nope nope").catch((e) => e);
    const unknownUser = await login("nope nope nope", "2.2.2.2", "ghost").catch((e) => e);
    expect(isDataError(wrongPassword, "INVALID_CREDENTIALS")).toBe(true);
    expect(isDataError(unknownUser, "INVALID_CREDENTIALS")).toBe(true);
    expect(wrongPassword.message).toBe(unknownUser.message);
  });

  it("refuses the sixth attempt from one IP, even with the right password", async () => {
    await users.createUser(sample);
    for (let i = 0; i < 5; i++) {
      await expect(login("wrong password", "9.9.9.9", `ghost${i}`)).rejects.toSatisfy((e) =>
        isDataError(e, "INVALID_CREDENTIALS"),
      );
    }
    await expect(login(sample.password, "9.9.9.9")).rejects.toSatisfy((e) => isDataError(e, "THROTTLED"));
  });

  it("refuses the sixth attempt against one username from different IPs", async () => {
    await users.createUser(sample);
    for (let i = 0; i < 5; i++) {
      await expect(login("wrong password", `10.0.0.${i}`)).rejects.toSatisfy((e) =>
        isDataError(e, "INVALID_CREDENTIALS"),
      );
    }
    await expect(login(sample.password, "10.0.0.99")).rejects.toSatisfy((e) => isDataError(e, "THROTTLED"));
  });

  it("works again once the attempts are older than 15 minutes", async () => {
    await users.createUser(sample);
    for (let i = 0; i < 5; i++) await login("wrong password", "7.7.7.7").catch(() => {});
    await expect(login(sample.password, "7.7.7.7")).rejects.toSatisfy((e) => isDataError(e, "THROTTLED"));

    const old = new Date(Date.now() - 16 * 60 * 1000);
    await models.LoginAttempt.updateMany({}, { $set: { at: old } });
    await expect(login(sample.password, "7.7.7.7")).resolves.toBeTruthy();
  });

  it("a success does not write attempt rows", async () => {
    await users.createUser(sample);
    await login(sample.password);
    expect(await models.LoginAttempt.countDocuments()).toBe(0);
  });
});

describe("indexes (AC-16)", () => {
  it("builds the unique username, partial email and TTL indexes", async () => {
    const userIndexes = await models.User.listIndexes();
    // Spec 0026: partial, so a purged tombstone (no username) does not collide.
    const username = userIndexes.find((i) => i.name === "username_live_1");
    expect(username?.unique).toBe(true);
    expect(username?.partialFilterExpression).toEqual({ username: { $type: "string" } });
    const email = userIndexes.find((i) => i.name === "email_1");
    expect(email?.unique).toBe(true);
    // Spec 0017 AC-13: unique among CONFIRMED addresses only.
    expect(email?.partialFilterExpression).toEqual({ emailVerifiedAt: { $type: "date" } });

    const attemptIndexes = await models.LoginAttempt.listIndexes();
    expect(attemptIndexes.find((i) => i.name === "at_1")?.expireAfterSeconds).toBe(900);
    expect(attemptIndexes.some((i) => i.name === "key_1_at_1")).toBe(true);
  });
});

describe("changeDisplayName (spec 0018 AC-19)", () => {
  it("saves a trimmed name", async () => {
    const created = await users.createUser(sample);
    expect(await users.changeDisplayName(created.id, "  Abhilash  ")).toBe("Abhilash");
    expect((await models.User.findById(created.id).lean())?.displayName).toBe("Abhilash");
  });

  it("refuses empty, too long and control character names and saves nothing", async () => {
    const created = await users.createUser(sample);
    for (const bad of ["   ", "x".repeat(41), "Ab\u0007hi"]) {
      await expect(users.changeDisplayName(created.id, bad)).rejects.toSatisfy((e) =>
        isDataError(e, "INVALID_DISPLAY_NAME"),
      );
    }
    expect((await models.User.findById(created.id).lean())?.displayName).toBe("Abhi");
  });

  it("answers an unknown id with NOT_FOUND", async () => {
    await expect(users.changeDisplayName("000000000000000000000000", "Sam")).rejects.toSatisfy((e) =>
      isDataError(e, "NOT_FOUND"),
    );
  });
});
