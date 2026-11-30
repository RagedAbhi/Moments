import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0006 AC-10, AC-15 and spec 0007 AC-1 to AC-4. Fake credentials are enough because signing is offline.

const SETTINGS = {
  S3_ENDPOINT: "https://s3.us-west-004.example.com",
  S3_REGION: "us-west-004",
  S3_BUCKET: "bucket",
  S3_ACCESS_KEY_ID: "AKIATEST",
  S3_SECRET_ACCESS_KEY: "secret",
};

beforeEach(() => {
  vi.resetModules();
  for (const [name, value] of Object.entries(SETTINGS)) process.env[name] = value;
});

afterEach(() => {
  vi.restoreAllMocks();
});

const key = "moments/64b0000000000000000000aa/11111111-1111-4111-8111-111111111111.jpg";

describe("settings", () => {
  for (const name of Object.keys(SETTINGS)) {
    it(`names ${name} when it is missing`, async () => {
      delete process.env[name];
      const { signedUploadUrl } = await import("./storage");
      await expect(signedUploadUrl(key, 1)).rejects.toThrow(name);
    });
  }

  it("never prints a secret value in the error", async () => {
    delete process.env.S3_BUCKET;
    const { signedUploadUrl } = await import("./storage");
    await expect(signedUploadUrl(key, 1)).rejects.not.toThrow(/secret|AKIATEST/);
  });
});

describe("signedUploadUrl", () => {
  it("signs content-length, content-type and cache-control, and lasts 10 minutes", async () => {
    const { signedUploadUrl } = await import("./storage");
    const url = new URL(await signedUploadUrl(key, 12345));
    const signed = (url.searchParams.get("X-Amz-SignedHeaders") ?? "").split(";");
    expect(signed).toEqual(expect.arrayContaining(["content-length", "content-type", "cache-control"]));
    expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(url.host).toBe("s3.us-west-004.example.com");
    expect(url.pathname).toBe(`/bucket/${key}`);
    expect(url.searchParams.get("X-Amz-Credential")).toContain("/us-west-004/");
  });

  it("makes different links for different sizes", async () => {
    const { signedUploadUrl } = await import("./storage");
    expect(await signedUploadUrl(key, 100)).not.toBe(await signedUploadUrl(key, 101));
  });
});

describe("signedPhotoUrl", () => {
  it("returns the same link twice within a UTC day", async () => {
    const { signedPhotoUrl } = await import("./storage");
    const morning = Date.UTC(2026, 10, 9, 1, 0, 0);
    const evening = Date.UTC(2026, 10, 9, 23, 0, 0);
    expect(await signedPhotoUrl(key, morning)).toBe(await signedPhotoUrl(key, evening));
  });

  it("changes on the next UTC day and always has at least 24 hours left", async () => {
    const { signedPhotoUrl } = await import("./storage");
    const a = await signedPhotoUrl(key, Date.UTC(2026, 10, 9, 23, 59, 0));
    const b = await signedPhotoUrl(key, Date.UTC(2026, 10, 10, 0, 1, 0));
    expect(a).not.toBe(b);
    const url = new URL(a);
    expect(url.searchParams.get("X-Amz-Date")).toBe("20261109T000000Z");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("172800");
  });
});

describe("objectSize and deleteObjects", () => {
  it("returns null for a missing object", async () => {
    const { S3Client } = await import("@aws-sdk/client-s3");
    vi.spyOn(S3Client.prototype, "send").mockRejectedValue(
      Object.assign(new Error("nope"), { name: "NotFound", $metadata: { httpStatusCode: 404 } }),
    );
    const { objectSize } = await import("./storage");
    expect(await objectSize(key)).toBeNull();
  });

  it("returns the size of an existing object", async () => {
    const { S3Client } = await import("@aws-sdk/client-s3");
    vi.spyOn(S3Client.prototype, "send").mockResolvedValue({ ContentLength: 4242 } as never);
    const { objectSize } = await import("./storage");
    expect(await objectSize(key)).toBe(4242);
  });

  it("does not throw when a delete fails", async () => {
    const { S3Client } = await import("@aws-sdk/client-s3");
    vi.spyOn(S3Client.prototype, "send").mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { deleteObjects } = await import("./storage");
    await expect(deleteObjects([key])).resolves.toBeUndefined();
  });
});

describe("deleteAllVersions (spec 0026 AC-8)", () => {
  it("erases every version and delete marker of the exact key across pages, and never another key", async () => {
    const { S3Client } = await import("@aws-sdk/client-s3");
    const calls: { name: string; input: Record<string, unknown> }[] = [];
    vi.spyOn(S3Client.prototype, "send").mockImplementation((async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      calls.push({ name: command.constructor.name, input: command.input });
      if (command.constructor.name === "ListObjectVersionsCommand") {
        if (!command.input.KeyMarker)
          return {
            IsTruncated: true,
            NextKeyMarker: key,
            NextVersionIdMarker: "v2",
            Versions: [{ Key: key, VersionId: "v1" }, { Key: `${key}.other`, VersionId: "x1" }],
          };
        return { IsTruncated: false, Versions: [{ Key: key, VersionId: "v2" }], DeleteMarkers: [{ Key: key, VersionId: "m1" }] };
      }
      return {};
    }) as never);
    const { deleteAllVersions } = await import("./storage");
    expect(await deleteAllVersions([key, key])).toBe(3);
    const deleted = calls.filter((c) => c.name === "DeleteObjectsCommand");
    expect(deleted).toHaveLength(1);
    expect((deleted[0]!.input.Delete as { Objects: unknown[] }).Objects).toEqual([
      { Key: key, VersionId: "v1" },
      { Key: key, VersionId: "v2" },
      { Key: key, VersionId: "m1" },
    ]);
    expect(calls.filter((c) => c.name === "ListObjectVersionsCommand")[1]!.input).toMatchObject({ KeyMarker: key, VersionIdMarker: "v2" });
  });

  it("throws when the store reports an error, and succeeds when nothing is left", async () => {
    const { S3Client } = await import("@aws-sdk/client-s3");
    const send = vi.spyOn(S3Client.prototype, "send");
    send.mockImplementationOnce((async () => ({ IsTruncated: false, Versions: [{ Key: key, VersionId: "v1" }] })) as never);
    send.mockImplementationOnce((async () => ({ Errors: [{ Key: key, Code: "AccessDenied" }] })) as never);
    const { deleteAllVersions } = await import("./storage");
    await expect(deleteAllVersions([key])).rejects.toThrow("STORAGE_DELETE_FAILED");
    send.mockImplementation((async () => ({ IsTruncated: false })) as never);
    expect(await deleteAllVersions([key])).toBe(0);
  });
});
