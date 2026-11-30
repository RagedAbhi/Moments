import "server-only";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectVersionsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ADMIN } from "@/lib/data/admin-rules";

// Photo storage through the S3 API, so any S3 compatible store works by changing settings only
// (spec 0007): check an object exists at its declared size, delete objects, and sign upload and
// read links (spec 0006). The bucket stays private; only signed links reach it.

let client: S3Client | null = null;

const SETTINGS = ["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;

function config() {
  const missing = SETTINGS.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`Photo storage is not set up. Missing: ${missing.join(", ")}.`);
  }
  return {
    endpoint: process.env.S3_ENDPOINT as string,
    region: process.env.S3_REGION as string,
    bucket: process.env.S3_BUCKET as string,
    accessKeyId: process.env.S3_ACCESS_KEY_ID as string,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY as string,
  };
}

function storage() {
  const { endpoint, region, bucket, accessKeyId, secretAccessKey } = config();
  client ??= new S3Client({
    region,
    endpoint,
    // Bucket name goes in the path, so no store needs wildcard DNS or certificates.
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    // The SDK's default checksum headers break signed browser uploads on non AWS stores (spec 0001).
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return { client, bucket };
}

/** Size in bytes of the object, or null when it does not exist. */
export async function objectSize(key: string): Promise<number | null> {
  const { client, bucket } = storage();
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
 * Reads one object into memory, for server side work on a small file (the blurred picture in an invite email,
 * spec 0020). The caller has already checked the person may use this photo. Throws when it cannot be read.
 */
export async function readObject(key: string): Promise<Buffer> {
  const { client, bucket } = storage();
  const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const bytes = await out.Body?.transformToByteArray();
  if (!bytes || bytes.length === 0) throw new Error("Empty object");
  return Buffer.from(bytes);
}

/**
 * Best effort delete. A failure leaves an orphan file, which spec 0001 accepts, so errors
 * are logged by type only and swallowed rather than failing a delete that already removed the rows.
 */
export async function deleteObjects(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  try {
    const { client, bucket } = storage();
    for (let i = 0; i < keys.length; i += 1000) {
      const batch = keys.slice(i, i + 1000);
      try {
        const result = await client.send(
          new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } }),
        );
        if (result.Errors?.length) console.error("Storage delete left orphans:", result.Errors.length);
      } catch (error) {
        console.error("Storage delete failed, files left as orphans:", (error as { name?: string }).name ?? "Error");
      }
    }
  } catch (error) {
    console.error("Storage delete failed, files left as orphans:", (error as { name?: string }).name ?? "Error");
  }
}

/**
 * Spec 0026 AC-8. Erases every stored version of each key, and every delete marker, for good. A normal delete on a
 * versioned store (Backblaze B2 keeps old versions) only hides the file, so this lists the versions of the exact key
 * and deletes each one by its version id. Unlike `deleteObjects` it is strict: any failed listing or delete throws, so
 * the caller keeps the row and tries again. Safe to repeat: a key with nothing left to erase succeeds. Returns how many
 * versions and markers were erased. Needs the `listFiles` and `deleteFiles` capabilities on the bucket key.
 */
export async function deleteAllVersions(keys: string[]): Promise<number> {
  const { client, bucket } = storage();
  let erased = 0;
  for (const key of new Set(keys)) {
    let keyMarker: string | undefined;
    let versionMarker: string | undefined;
    const found: { Key: string; VersionId?: string }[] = [];
    for (;;) {
      const page = await client.send(
        new ListObjectVersionsCommand({ Bucket: bucket, Prefix: key, KeyMarker: keyMarker, VersionIdMarker: versionMarker }),
      );
      // A prefix match can return other keys that start with the same text, so keep only the exact key.
      for (const item of [...(page.Versions ?? []), ...(page.DeleteMarkers ?? [])])
        if (item.Key === key) found.push({ Key: key, VersionId: item.VersionId });
      if (!page.IsTruncated) break;
      keyMarker = page.NextKeyMarker;
      versionMarker = page.NextVersionIdMarker;
      if (!keyMarker && !versionMarker) break;
    }
    for (let i = 0; i < found.length; i += 1000) {
      const batch = found.slice(i, i + 1000);
      const result = await client.send(
        new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: batch, Quiet: true } }),
      );
      if (result.Errors?.length) throw new Error("STORAGE_DELETE_FAILED");
      erased += batch.length;
    }
  }
  return erased;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * AC-15. A signed read link. The caller has already checked the person may see this photo.
 * The link is signed with the start of the current UTC day and lasts 48 hours, so the same link is
 * made all day (the browser can cache it) and always has at least 24 hours left.
 */
export async function signedPhotoUrl(key: string, now: number = Date.now()): Promise<string> {
  const { client, bucket } = storage();
  const signingDate = new Date(Math.floor(now / DAY_MS) * DAY_MS);
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
    expiresIn: 2 * 24 * 60 * 60,
    signingDate,
  });
}

/**
 * Spec 0024 AC-9. A read link for the admin console. Signed with the current time and good for 15 minutes, so a link
 * left in a browser tab stops working and a page refresh makes a new one. The caller has already checked the admin.
 */
export async function signedAdminPhotoUrl(key: string, now: number = Date.now()): Promise<string> {
  const { client, bucket } = storage();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
    expiresIn: ADMIN.photoLinkSeconds,
    signingDate: new Date(now),
  });
}

export const UPLOAD_CACHE_CONTROL = "private, max-age=31536000, immutable";
export const UPLOAD_LINK_SECONDS = 10 * 60;

/**
 * AC-10. A link that allows one JPEG of exactly `size` bytes with a fixed cache header, for 10 minutes.
 * The three headers are signed, so a request that changes any of them is refused by storage.
 */
export async function signedUploadUrl(key: string, size: number): Promise<string> {
  const { client, bucket } = storage();
  return getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: "image/jpeg",
      ContentLength: size,
      CacheControl: UPLOAD_CACHE_CONTROL,
    }),
    { expiresIn: UPLOAD_LINK_SECONDS, signableHeaders: new Set(["content-type", "content-length", "cache-control"]) },
  );
}
