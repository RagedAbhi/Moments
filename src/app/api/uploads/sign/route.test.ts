import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0006 AC-10, AC-12: the upload sign route, on an in memory MongoDB with the session swapped out.

let viewerId: string | null = null;
vi.mock("@/lib/session", () => ({
  getCurrentUser: async () => (viewerId ? { id: viewerId } : null),
}));
vi.mock("@/lib/storage", () => ({
  signedUploadUrl: async (key: string, size: number) => `https://storage.test/${key}?size=${size}`,
}));

let server: MongoMemoryServer;
let POST: (request: Request) => Promise<Response>;
let reservation: typeof import("@/lib/reservation");
let LoginAttempt: mongoose.Model<unknown>;

const me = "64b000000000000000000001";
const moment = "64b0000000000000000000aa";

beforeAll(async () => {
  process.env.SESSION_SECRET = "a-test-secret-that-is-at-least-32-characters-long";
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  ({ POST } = await import("./route"));
  reservation = await import("@/lib/reservation");
  await (await import("@/lib/db")).connectDb();
  LoginAttempt = (await import("@/models/login-attempt")).LoginAttempt as unknown as mongoose.Model<unknown>;
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  viewerId = me;
  await LoginAttempt.deleteMany({});
});

const call = (body: unknown) =>
  POST(new Request("http://localhost/api/uploads/sign", { method: "POST", body: JSON.stringify(body) }));
const good = (over: Record<string, unknown> = {}) => ({
  momentId: moment,
  token: reservation.makeReservation(me, moment),
  size: 1000,
  thumbSize: 100,
  ...over,
});

describe("POST /api/uploads/sign", () => {
  it("gives links for a key under the Moment's own folder, with the thumbnail beside it", async () => {
    const response = await call(good());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.key).toMatch(new RegExp(`^moments/${moment}/[0-9a-f-]{36}\\.jpg$`));
    expect(body.thumbKey).toBe(body.key.replace(/\.jpg$/, "-thumb.jpg"));
    expect(body.putUrl).toContain("size=1000");
    expect(body.thumbPutUrl).toContain("size=100");
  });

  it("answers 401 JSON with no cookie, and does not redirect (AC-12)", async () => {
    viewerId = null;
    const response = await call(good());
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.redirected).toBe(false);
  });

  it("answers 403 for a missing, expired, other person's or other Moment's token", async () => {
    expect((await call(good({ token: "" }))).status).toBe(403);
    expect((await call(good({ token: reservation.makeReservation(me, moment, Date.now() - 7 * 3600_000) }))).status).toBe(403);
    expect((await call(good({ token: reservation.makeReservation("64b000000000000000000002", moment) }))).status).toBe(403);
    expect((await call(good({ momentId: "64b0000000000000000000bb" }))).status).toBe(403);
  });

  it("answers 422 for sizes of 0, over 5 MB, thumbnail over 512 KB, or junk", async () => {
    expect((await call(good({ size: 0 }))).status).toBe(422);
    expect((await call(good({ size: 5 * 1024 * 1024 + 1 }))).status).toBe(422);
    expect((await call(good({ size: 5 * 1024 * 1024 }))).status).toBe(200);
    expect((await call(good({ thumbSize: 512 * 1024 + 1 }))).status).toBe(422);
    expect((await call(good({ size: 1.5 }))).status).toBe(422);
    expect((await call(good({ size: "10" }))).status).toBe(422);
    expect((await call({})).status).toBe(422);
  });

  it("answers 429 on the 61st link in 15 minutes", async () => {
    for (let i = 0; i < 60; i++) expect((await call(good())).status).toBe(200);
    expect((await call(good())).status).toBe(429);
  });
});
