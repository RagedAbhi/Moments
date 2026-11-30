// Proves the photo bucket works end to end with the real signing code (spec 0007 AC-5):
//   pnpm storage:check
// Never prints keys, signed links or the secret. Exits non zero on any failed step.
import { deleteAllVersions, deleteObjects, objectSize, signedPhotoUrl, signedUploadUrl, UPLOAD_CACHE_CONTROL } from "../src/lib/storage";

const ORIGIN = "http://localhost:3000";
const key = `moments/storage-check/${Date.now()}.jpg`;
// A tiny valid JPEG header plus filler; storage does not inspect the bytes.
const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);

let failed = false;

async function step(name: string, run: () => Promise<string | void>) {
  try {
    const note = await run();
    console.log(`PASS  ${name}${note ? ` (${note})` : ""}`);
    return true;
  } catch (error) {
    failed = true;
    const reason = error instanceof Error ? error.message : "unknown error";
    console.log(`FAIL  ${name}: ${reason}`);
    return false;
  }
}

async function main() {
  let uploadUrl = "";
  try {
    uploadUrl = await signedUploadUrl(key, bytes.length);
  } catch (error) {
    console.log(`FAIL  settings: ${error instanceof Error ? error.message : "unknown error"}`);
    process.exit(1);
  }

  const uploaded = await (async () => {
    const preflight = await step("1 browser preflight (PUT from localhost)", async () => {
      const res = await fetch(uploadUrl, {
        method: "OPTIONS",
        headers: {
          Origin: ORIGIN,
          "Access-Control-Request-Method": "PUT",
          "Access-Control-Request-Headers": "content-type,cache-control",
        },
      });
      const origin = res.headers.get("access-control-allow-origin");
      const methods = (res.headers.get("access-control-allow-methods") ?? "").toUpperCase();
      if (!res.ok) throw new Error(`storage answered ${res.status}; add a CORS rule for ${ORIGIN} allowing PUT`);
      if (origin !== ORIGIN && origin !== "*") throw new Error(`origin ${ORIGIN} is not allowed by the CORS rule`);
      if (methods && !methods.includes("PUT")) throw new Error("the CORS rule does not allow PUT");
    });
    const put = await step("2 signed upload with the exact signed headers", async () => {
      const res = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "content-type": "image/jpeg", "cache-control": UPLOAD_CACHE_CONTROL },
        body: bytes,
      });
      if (!res.ok) throw new Error(`storage refused the upload with ${res.status}`);
    });
    return preflight && put;
  })();

  if (uploaded) {
    await step("3 size check", async () => {
      const size = await objectSize(key);
      if (size !== bytes.length) throw new Error(`expected ${bytes.length} bytes, storage reports ${size}`);
    });
    await step("4 signed read returns the same bytes", async () => {
      const res = await fetch(await signedPhotoUrl(key));
      if (!res.ok) throw new Error(`storage refused the read with ${res.status}`);
      const got = new Uint8Array(await res.arrayBuffer());
      if (got.length !== bytes.length || got.some((b, i) => b !== bytes[i])) throw new Error("bytes differ");
    });
  } else {
    console.log("SKIP  steps 3 and 4 (no uploaded file)");
  }

  // Always clean up, even when a step failed.
  await step("5 delete", async () => {
    await deleteObjects([key]);
  });
  await step("6 object is gone", async () => {
    const size = await objectSize(key);
    if (size !== null) throw new Error("the file is still there after delete");
  });
  // Spec 0026: the purge erases every stored version. The key needs the listFiles and deleteFiles capabilities.
  await step("7 erase every version (needed by the purge)", async () => {
    const erased = await deleteAllVersions([key]);
    return `${erased} hidden versions or markers erased`;
  });

  console.log(failed ? "\nStorage check FAILED." : "\nStorage check passed. Your bucket is ready.");
  process.exit(failed ? 1 : 0);
}

main().catch(() => {
  console.log("FAIL  unexpected error");
  process.exit(1);
});
