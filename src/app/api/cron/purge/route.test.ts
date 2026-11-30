import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0026 AC-1, AC-3, AC-15. The route: who may run the purge, and what it answers.

const purge = vi.hoisted(() => ({ runPurge: vi.fn() }));
vi.mock("@/lib/data/purge", () => ({ runPurge: purge.runPurge }));

const SECRET = "s".repeat(40);
const call = async (header?: string) => {
  const { GET } = await import("./route");
  return GET(new Request("http://localhost/api/cron/purge", { headers: header ? { authorization: header } : {} }));
};

beforeEach(() => {
  purge.runPurge.mockReset();
  process.env.CRON_SECRET = SECRET;
});
afterEach(() => {
  delete process.env.CRON_SECRET;
});

describe("GET /api/cron/purge", () => {
  it("runs nothing without the header, with a wrong one, or with a session cookie alone", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer nope")).status).toBe(401);
    expect((await call(`Basic ${SECRET}`)).status).toBe(401);
    const { GET } = await import("./route");
    const withCookie = await GET(new Request("http://localhost/api/cron/purge", { headers: { cookie: "moments_session=abc; moments_admin=abc" } }));
    expect(withCookie.status).toBe(401);
    expect(purge.runPurge).not.toHaveBeenCalled();
  });

  it("answers 503 and runs nothing when CRON_SECRET is not set, even for an empty bearer", async () => {
    delete process.env.CRON_SECRET;
    expect((await call("Bearer ")).status).toBe(503);
    expect((await call("Bearer anything")).status).toBe(503);
    expect(purge.runPurge).not.toHaveBeenCalled();
  });

  it("runs with the right secret and answers counts only, never cached", async () => {
    purge.runPurge.mockResolvedValue({ status: "ok", mode: "dry", counts: { moments: 2, files: 6 } });
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true, mode: "dry", status: "ok", counts: { moments: 2, files: 6 } });
  });

  it("answers 409 while another run is going", async () => {
    purge.runPurge.mockResolvedValue({ status: "already_running" });
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, status: "running" });
  });

  it("answers 500 with no detail when the run cannot start, and logs the type only", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    purge.runPurge.mockRejectedValue(Object.assign(new Error("mongodb://user:pass@host failed"), { name: "MongoNetworkError" }));
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/mongodb:|pass/);
    log.mockRestore();
  });
});
