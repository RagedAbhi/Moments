import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MESSAGES } from "@/lib/messages";

// updateDisplayName (spec 0018 AC-19) on an in memory MongoDB, with the session and cache swapped out.

let viewerId: string | null = null;
const revalidated: unknown[][] = [];
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidated.push(args) }));
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () => null,
  verifySession: async () => {
    if (!viewerId) throw new Error("NEXT_REDIRECT");
    return { id: viewerId };
  },
}));

let server: MongoMemoryServer;
let actions: typeof import("./profile");
let User: typeof import("@/models/user").User;
let LoginAttempt: typeof import("@/models/login-attempt").LoginAttempt;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  actions = await import("./profile");
  User = (await import("@/models/user")).User;
  LoginAttempt = (await import("@/models/login-attempt")).LoginAttempt;
  await (await import("@/lib/db")).connectDb();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  viewerId = null;
  revalidated.length = 0;
  await Promise.all([User.deleteMany({}), LoginAttempt.deleteMany({})]);
});

const form = (displayName: string) => {
  const data = new FormData();
  data.set("displayName", displayName);
  return data;
};

async function me() {
  const user = await User.create({ username: "abhi", displayName: "Abhi", passwordHash: "x" });
  viewerId = user._id.toString();
  return viewerId;
}

describe("updateDisplayName", () => {
  it("saves a trimmed name and refreshes the layout", async () => {
    const id = await me();
    const result = await actions.updateDisplayName({}, form("  Abhilash "));
    expect(result.ok).toBe(true);
    expect((await User.findById(id).lean())?.displayName).toBe("Abhilash");
    expect(revalidated).toContainEqual(["/", "layout"]);
  });

  it("shows the name message and saves nothing for empty, long and control character names", async () => {
    const id = await me();
    for (const bad of ["", "   ", "x".repeat(41), "Ab\u0007hi"]) {
      const result = await actions.updateDisplayName({}, form(bad));
      expect(result.errors?.displayName).toBe(MESSAGES.displayNameInvalid);
    }
    expect((await User.findById(id).lean())?.displayName).toBe("Abhi");
  });

  it("answers the eleventh change in the window with Slow down and saves nothing", async () => {
    const id = await me();
    for (let i = 0; i < 10; i++) {
      expect((await actions.updateDisplayName({}, form(`Name ${i}`))).ok).toBe(true);
    }
    const result = await actions.updateDisplayName({}, form("Eleventh"));
    expect(result.message).toBe(MESSAGES.slowDown);
    expect((await User.findById(id).lean())?.displayName).toBe("Name 9");
  });

  it("refuses a signed out caller", async () => {
    await expect(actions.updateDisplayName({}, form("Sam"))).rejects.toThrow("NEXT_REDIRECT");
  });
});
