import "server-only";
import { createHmac, randomInt } from "node:crypto";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { sendAdminCodeEmail } from "@/lib/email";
import { Admin } from "@/models/admin";
import { AdminCode } from "@/models/admin-code";
import { AdminDevice } from "@/models/admin-device";
import { AdminEvent } from "@/models/admin-event";
import { AdminSession } from "@/models/admin-session";
import { DailyAttempt } from "@/models/daily-attempt";
import { LoginAttempt } from "@/models/login-attempt";
import {
  ADMIN,
  ADMIN_KEY_PREFIX,
  clipUserAgent,
  isValidAdminPassword,
  type AdminEventKind,
} from "./admin-rules";
import { adminEventToAudit, recordAuditBestEffort } from "./audit";
import { DataError } from "./errors";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "./password";
import {
  isValidEmail,
  isValidUsername,
  maskEmail,
  normalizeEmail,
  normalizeUsername,
  THROTTLE,
} from "./rules";
import {
  addDaily,
  adminCodeKey,
  adminCodeWrongKey,
  adminDeviceKey,
  adminIpKey,
  adminUserKey,
  consumeRate,
  dailyCount,
  releaseRows,
  reserveTries,
} from "./throttle";
import { generateToken, hashToken, looksLikeToken } from "./tokens";

// Spec 0022. Admin sign in: a password, then a code by email unless the device is remembered. Admins live in their own
// collection and can never be a `User`. Secrets (password, code, token) are never stored or logged in plain form, and the
// typed username is never stored (only a hash, in a throttle key).

export type AdminCtx = { ip: string; userAgent: string };

/** AC-8. The only writer of `AdminEvent`. There is no function that edits or deletes one. */
export async function recordAdminEvent(
  kind: AdminEventKind,
  ctx: AdminCtx,
  extra: { adminId?: Types.ObjectId | string | null; detail?: string } = {},
): Promise<void> {
  await connectDb();
  const event = await AdminEvent.create({
    kind,
    at: new Date(),
    adminId: extra.adminId
      ? new Types.ObjectId(extra.adminId.toString())
      : undefined,
    ip: ctx.ip,
    userAgent: clipUserAgent(ctx.userAgent),
    detail: extra.detail,
  });
  // Spec 0023 AC-9. The same event is also an audit line, best effort, so the audit log starts complete.
  await recordAuditBestEffort(adminEventToAudit(event));
}

function codeSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new Error(
      "SESSION_SECRET must be at least 32 characters. See .env.example.",
    );
  return secret;
}

/** HMAC (SHA 256, key SESSION_SECRET, message `adminId:code`). */
export function hashCode(adminId: string, code: string): string {
  return createHmac("sha256", codeSecret())
    .update(`${adminId}:${code}`)
    .digest("hex");
}

/** The username throttle key part: an HMAC of the normalized name, so the typed text is never stored and not recoverable. */
export function usernameKeyHash(normalizedUsername: string): string {
  return createHmac("sha256", codeSecret())
    .update(`admin-user:${normalizedUsername}`)
    .digest("hex");
}

/** `locked` is written once per key per window, not on every refused try. */
async function recordLockedOnce(ctx: AdminCtx, detail: string): Promise<void> {
  const since = new Date(Date.now() - THROTTLE.windowMs);
  const exists = await AdminEvent.exists({
    kind: "locked",
    detail,
    ip: ctx.ip,
    at: { $gte: since },
  });
  if (!exists) await recordAdminEvent("locked", ctx, { detail });
}

async function findLiveDevice(rawToken: string | undefined) {
  if (!rawToken || !looksLikeToken(rawToken)) return null;
  return AdminDevice.findOne({
    tokenHash: hashToken(rawToken),
    expiresAt: { $gt: new Date() },
  }).lean();
}

async function openSession(
  adminId: Types.ObjectId,
  ctx: AdminCtx,
  deviceId?: Types.ObjectId,
): Promise<string> {
  const token = generateToken();
  const now = new Date();
  await AdminSession.create({
    adminId,
    tokenHash: hashToken(token),
    deviceId,
    createdAt: now,
    lastSeenAt: now,
    expireAt: new Date(now.getTime() + ADMIN.sessionIdleMs),
    ip: ctx.ip,
    userAgent: clipUserAgent(ctx.userAgent),
  });
  // previousSignInAt takes the old lastSignInAt in one step, so the home page shows the sign in before this one.
  await Admin.updateOne(
    { _id: adminId },
    [{ $set: { previousSignInAt: "$lastSignInAt", lastSignInAt: now } }],
    { updatePipeline: true },
  );
  return token;
}

export type StartResult =
  | { step: "signed_in"; sessionToken: string }
  | { step: "code"; challenge: string; maskedEmail: string };

/**
 * AC-3, AC-4, AC-6. The password step. Throws INVALID_CREDENTIALS (same for a wrong name and a wrong password),
 * THROTTLED, or INVITE_MAIL_FAILED when the code mail could not be sent.
 */
export async function startAdminSignIn(input: {
  username: string;
  password: string;
  ctx: AdminCtx;
  deviceToken?: string;
}): Promise<StartResult> {
  await connectDb();
  const { ctx } = input;
  const normalized = normalizeUsername(input.username).slice(0, 64);
  const device = await findLiveDevice(input.deviceToken);

  // A valid device cookie is counted only on its own key, so a stranger guessing the name cannot lock the owner out.
  const entries = device
    ? [{ key: adminDeviceKey(device._id.toString()), max: ADMIN.ipTriesMax }]
    : [
        {
          key: adminUserKey(usernameKeyHash(normalized)),
          max: ADMIN.userTriesMax,
        },
        { key: adminIpKey(ctx.ip), max: ADMIN.ipTriesMax },
      ];
  let rows: Types.ObjectId[];
  try {
    rows = await reserveTries(entries);
  } catch (error) {
    if (error instanceof DataError && error.code === "THROTTLED")
      await recordLockedOnce(ctx, device ? "device" : "password");
    throw error;
  }

  const admin =
    normalized && isValidUsername(normalized)
      ? await Admin.findOne({ username: normalized }).lean()
      : null;
  const ok = admin
    ? await verifyPassword(admin.passwordHash, input.password)
    : await verifyAgainstDummy(input.password);
  if (!admin || !ok) {
    await recordAdminEvent("password_wrong", ctx, { adminId: admin?._id });
    throw new DataError("INVALID_CREDENTIALS");
  }
  await releaseRows(rows);
  await recordAdminEvent("password_ok", ctx, { adminId: admin._id });

  if (device && device.adminId.equals(admin._id)) {
    await AdminDevice.updateOne(
      { _id: device._id },
      { $set: { lastUsedAt: new Date() } },
    );
    const sessionToken = await openSession(admin._id, ctx, device._id);
    await recordAdminEvent("device_used", ctx, { adminId: admin._id });
    await recordAdminEvent("sign_in", ctx, { adminId: admin._id });
    return { step: "signed_in", sessionToken };
  }

  // New device: send a code. At most 3 per window; the 4th gets the throttled message and a `locked` event.
  let rateRow: Types.ObjectId;
  try {
    rateRow = await consumeRate(
      adminCodeKey(admin._id.toString()),
      ADMIN.codesMax,
    );
  } catch (error) {
    if (error instanceof DataError && error.code === "THROTTLED")
      await recordAdminEvent("locked", ctx, {
        adminId: admin._id,
        detail: "code",
      });
    throw error;
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const challenge = generateToken();
  const adminId = admin._id.toString();
  const challengeHash = hashToken(challenge);
  await AdminCode.findOneAndReplace(
    { adminId: admin._id },
    {
      adminId: admin._id,
      challengeHash,
      codeHash: hashCode(adminId, code),
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + ADMIN.codeMs),
      wrongTries: 0,
    },
    { upsert: true },
  );
  try {
    await sendAdminCodeEmail(admin.email, code);
  } catch {
    await AdminCode.deleteOne({ adminId: admin._id, challengeHash });
    await releaseRows([rateRow]);
    await recordAdminEvent("code_failed", ctx, { adminId: admin._id });
    throw new DataError("INVITE_MAIL_FAILED");
  }
  await recordAdminEvent("code_sent", ctx, { adminId: admin._id });
  return { step: "code", challenge, maskedEmail: maskEmail(admin.email) };
}

/** The masked address for a live code step, or null when the step cookie points at a missing, expired or killed code. */
export async function findCodeStep(
  challenge: string | undefined,
): Promise<{ maskedEmail: string } | null> {
  if (!challenge || !looksLikeToken(challenge)) return null;
  await connectDb();
  const row = await AdminCode.findOne({
    challengeHash: hashToken(challenge),
    expiresAt: { $gt: new Date() },
    wrongTries: { $lt: ADMIN.codeWrongMax },
  }).lean();
  if (!row) return null;
  const admin = await Admin.findById(row.adminId, { email: 1 }).lean();
  return admin ? { maskedEmail: maskEmail(admin.email) } : null;
}

export type FinishResult = { sessionToken: string; deviceToken?: string };

/**
 * AC-4, AC-6. The code step. INVALID_CREDENTIALS: wrong code, tries left. TOKEN_EXPIRED: the code is gone, expired or
 * killed by this try (go back to the password). The wrong try count and the single use are atomic updates.
 */
export async function finishAdminSignIn(input: {
  challenge: string;
  code: string;
  remember: boolean;
  ctx: AdminCtx;
}): Promise<FinishResult> {
  await connectDb();
  const { ctx } = input;
  if (!looksLikeToken(input.challenge)) throw new DataError("TOKEN_INVALID");
  const challengeHash = hashToken(input.challenge);
  const row = await AdminCode.findOne({
    challengeHash,
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!row) throw new DataError("TOKEN_EXPIRED");

  // The daily cap on wrong codes: past it, the code step is refused until tomorrow or `pnpm admin:unlock`.
  const wrongKey = adminCodeWrongKey(row.adminId.toString());
  if ((await dailyCount(wrongKey)) >= ADMIN.codeWrongDailyMax) {
    await recordLockedOnce(ctx, "codeday");
    throw new DataError("THROTTLED");
  }

  const submitted = /^\d{6}$/.test(input.code.trim()) ? input.code.trim() : "";
  const used = submitted
    ? await AdminCode.findOneAndDelete({
        _id: row._id,
        challengeHash,
        codeHash: hashCode(row.adminId.toString(), submitted),
        wrongTries: { $lt: ADMIN.codeWrongMax },
        expiresAt: { $gt: new Date() },
      })
    : null;

  if (!used) {
    const after = await AdminCode.findOneAndUpdate(
      { _id: row._id, challengeHash, wrongTries: { $lt: ADMIN.codeWrongMax } },
      { $inc: { wrongTries: 1 } },
      { returnDocument: "after" },
    );
    if (!after) throw new DataError("TOKEN_EXPIRED");
    await addDaily(wrongKey);
    await recordAdminEvent("code_wrong", ctx, { adminId: row.adminId });
    if (after.wrongTries >= ADMIN.codeWrongMax) {
      await AdminCode.deleteOne({ _id: row._id });
      throw new DataError("TOKEN_EXPIRED");
    }
    throw new DataError("INVALID_CREDENTIALS");
  }

  const adminId = row.adminId;
  await recordAdminEvent("code_ok", ctx, { adminId });
  let deviceToken: string | undefined;
  let deviceId: Types.ObjectId | undefined;
  if (input.remember) {
    deviceToken = generateToken();
    const now = new Date();
    const device = await AdminDevice.create({
      adminId,
      tokenHash: hashToken(deviceToken),
      createdAt: now,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + ADMIN.deviceMs),
      userAgent: clipUserAgent(ctx.userAgent),
    });
    deviceId = device._id;
  }
  const sessionToken = await openSession(adminId, ctx, deviceId);
  await recordAdminEvent("sign_in", ctx, { adminId });
  if (deviceId) await recordAdminEvent("device_trusted", ctx, { adminId });
  return { sessionToken, deviceToken };
}

export type AdminSessionInfo = { adminId: Types.ObjectId; username: string };

/**
 * AC-5. The live session for a cookie token, or null. 30 minutes without use ends it; an ended row records `idle_end`
 * once (the delete is atomic) and is gone. `lastSeenAt` moves forward when older than a minute.
 */
export async function findAdminSession(
  token: string | undefined,
  ctx: AdminCtx,
): Promise<AdminSessionInfo | null> {
  if (!token || !looksLikeToken(token)) return null;
  await connectDb();
  const tokenHash = hashToken(token);
  const now = new Date();
  const session = await AdminSession.findOne({ tokenHash }).lean();
  if (!session) return null;
  if (session.expireAt.getTime() <= now.getTime()) {
    const removed = await AdminSession.findOneAndDelete({
      _id: session._id,
      expireAt: { $lte: now },
    });
    if (removed)
      await recordAdminEvent("idle_end", ctx, { adminId: session.adminId });
    return null;
  }
  const admin = await Admin.findById(session.adminId, { username: 1 }).lean();
  if (!admin) return null;
  if (now.getTime() - session.lastSeenAt.getTime() > ADMIN.touchAfterMs) {
    await AdminSession.updateOne(
      { _id: session._id, expireAt: { $gt: now } },
      {
        $set: {
          lastSeenAt: now,
          expireAt: new Date(now.getTime() + ADMIN.sessionIdleMs),
        },
      },
    );
  }
  return { adminId: admin._id, username: admin.username };
}

export async function endAdminSession(
  token: string | undefined,
  ctx: AdminCtx,
): Promise<void> {
  if (!token || !looksLikeToken(token)) return;
  await connectDb();
  const removed = await AdminSession.findOneAndDelete({
    tokenHash: hashToken(token),
  });
  if (removed)
    await recordAdminEvent("sign_out", ctx, { adminId: removed.adminId });
}

/** AC-6. Forgetting a device also ends every session opened with it. */
export async function forgetAdminDevice(
  adminId: Types.ObjectId,
  deviceId: string,
  ctx: AdminCtx,
): Promise<void> {
  await connectDb();
  if (!Types.ObjectId.isValid(deviceId)) throw new DataError("NOT_FOUND");
  const removed = await AdminDevice.findOneAndDelete({
    _id: new Types.ObjectId(deviceId),
    adminId,
  });
  if (!removed) throw new DataError("NOT_FOUND");
  await AdminSession.deleteMany({ deviceId: removed._id });
  await recordAdminEvent("device_forgotten", ctx, { adminId });
}

export type AdminDeviceRow = {
  id: string;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
  userAgent: string;
};

export async function listAdminDevices(
  adminId: Types.ObjectId,
): Promise<AdminDeviceRow[]> {
  await connectDb();
  const rows = await AdminDevice.find({
    adminId,
    expiresAt: { $gt: new Date() },
  })
    .sort({ createdAt: -1 })
    .lean();
  return rows.map((r) => ({
    id: r._id.toString(),
    createdAt: r.createdAt,
    lastUsedAt: r.lastUsedAt,
    expiresAt: r.expiresAt,
    userAgent: r.userAgent ?? "",
  }));
}

export type AdminEventRow = {
  id: string;
  at: Date;
  kind: string;
  ip: string;
  userAgent: string;
  known: boolean;
  detail?: string;
};

/** AC-7. The newest events. All of them, because there is one admin and unknown guesses have no `adminId`. */
export async function recentAdminEvents(limit = 20): Promise<AdminEventRow[]> {
  await connectDb();
  const rows = await AdminEvent.find({})
    .sort({ at: -1, _id: -1 })
    .limit(limit)
    .lean();
  return rows.map((r) => ({
    id: r._id.toString(),
    at: r.at,
    kind: r.kind,
    ip: r.ip,
    userAgent: r.userAgent ?? "",
    known: Boolean(r.adminId),
    detail: r.detail ?? undefined,
  }));
}

export async function adminProfile(
  adminId: Types.ObjectId,
): Promise<{ username: string; previousSignInAt: Date | null } | null> {
  await connectDb();
  const admin = await Admin.findById(adminId, {
    username: 1,
    previousSignInAt: 1,
  }).lean();
  return admin
    ? {
        username: admin.username,
        previousSignInAt: admin.previousSignInAt ?? null,
      }
    : null;
}

const COMMAND_CTX: AdminCtx = { ip: "terminal", userAgent: "" };

/** AC-2. Used only by `pnpm admin:create`. One admin; refuses a second. */
export async function createAdmin(input: {
  username: string;
  email: string;
  password: string;
}): Promise<Types.ObjectId> {
  await connectDb();
  const username = normalizeUsername(input.username);
  const email = normalizeEmail(input.email);
  if (!isValidUsername(username)) throw new DataError("INVALID_USERNAME");
  if (!isValidEmail(email)) throw new DataError("INVALID_EMAIL");
  if (!isValidAdminPassword(input.password))
    throw new DataError("INVALID_PASSWORD");
  if ((await Admin.countDocuments({})) > 0)
    throw new DataError("USERNAME_TAKEN", "An admin already exists.");
  const admin = await Admin.create({
    username,
    email,
    passwordHash: await hashPassword(input.password),
  });
  await recordAdminEvent("admin_created", COMMAND_CTX, { adminId: admin._id });
  return admin._id;
}

/** AC-9. Used only by `pnpm admin:password`. Ends every session, forgets every device, clears locks. */
export async function changeAdminPassword(input: {
  password: string;
  email?: string;
}): Promise<void> {
  await connectDb();
  const admin = await Admin.findOne({}).lean();
  if (!admin) throw new DataError("NOT_FOUND");
  if (!isValidAdminPassword(input.password))
    throw new DataError("INVALID_PASSWORD");
  const set: Record<string, string> = {
    passwordHash: await hashPassword(input.password),
  };
  if (input.email) {
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) throw new DataError("INVALID_EMAIL");
    set.email = email;
  }
  await Admin.updateOne({ _id: admin._id }, { $set: set });
  await Promise.all([
    AdminSession.deleteMany({ adminId: admin._id }),
    AdminDevice.deleteMany({ adminId: admin._id }),
    AdminCode.deleteMany({ adminId: admin._id }),
    LoginAttempt.deleteMany({ key: { $regex: `^${ADMIN_KEY_PREFIX}` } }),
    DailyAttempt.deleteMany({ key: { $regex: `^${ADMIN_KEY_PREFIX}` } }),
  ]);
  await recordAdminEvent("password_changed", COMMAND_CTX, {
    adminId: admin._id,
  });
}

/** AC-3, AC-9. Used only by `pnpm admin:unlock`. */
export async function unlockAdmin(): Promise<void> {
  await connectDb();
  await Promise.all([
    LoginAttempt.deleteMany({ key: { $regex: `^${ADMIN_KEY_PREFIX}` } }),
    DailyAttempt.deleteMany({ key: { $regex: `^${ADMIN_KEY_PREFIX}` } }),
  ]);
  await recordAdminEvent("admin_unlocked", COMMAND_CTX);
}
