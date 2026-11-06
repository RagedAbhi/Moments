import "server-only";
import { DeleteObjectsCommand, HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";

// Cloudflare R2 through the S3 API. Only what the data layer needs lives here:
// check an object exists at its declared size, and delete objects. Signing upload and
// read URLs belongs to the Pin a Moment and Hearth features.

let client: S3Client | null = null;

function config() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error("R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET must be set.");
  }
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

function r2() {
  const { accountId, accessKeyId, secretAccessKey, bucket } = config();
  client ??= new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
    // The SDK's default checksum headers break R2 signed requests (spec 0001).
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return { client, bucket };
}

/** Size in bytes of the object, or null when it does not exist. */
export async function objectSize(key: string): Promise<number | null> {
  const { client, bucket } = r2();
  try {
    const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return head.ContentLength ?? 0;
  } catch (error) {
    const name = (error as { name?: string }).name;
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (name === "NotFound" || name === "NoSuchKey" || status === 404) return null;
    throw error;
  }
}

/**
 * Best effort delete. A failure leaves an orphan file, which spec 0001 accepts, so errors
 * are logged and swallowed rather than failing a delete that already removed the rows.
 */
export async function deleteObjects(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const { client, bucket } = r2();
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000);
    try {
      const result = await client.send(
        new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } }),
      );
      if (result.Errors?.length) console.error("R2 delete left orphans:", result.Errors.map((e) => e.Key));
    } catch (error) {
      console.error("R2 delete failed, files left as orphans:", batch, error);
    }
  }
}
