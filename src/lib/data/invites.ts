import "server-only";
import type { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Invite } from "@/models/invite";
import { Moment } from "@/models/moment";
import { User } from "@/models/user";
import { DataError } from "./errors";
import { NOT_DELETED, type PersonView } from "./friends";
import { parseObjectId } from "./ids";
import {
  INVITE_EMAIL,
  INVITE_OPEN_MAX,
  LIFETIME,
  LIMITS,
  isValidEmail,
  normalizeEmail,
} from "./rules";
import { consumeDailyRate, inviteMailKey } from "./throttle";
import { generateToken, hashToken, looksLikeToken } from "./tokens";

// AC-11. An invite is for someone not yet in the app. It works once, for 7 days, and its inviter
// can cancel it. Signing up through it is `createUser` with an invite token (users.ts).

export type CreatedInvite = {
  id: string;
  /** The raw token for the link. Shown once, never stored. */
  token: string;
  expiresAt: Date;
};

/** One definition of "open", shared by the caps and the list so they cannot drift (spec 0005). */
function openInviteFilter(inviterId: Types.ObjectId, now: Date) {
  return {
    inviterId,
    usedAt: null,
    cancelledAt: null,
    expiresAt: { $gt: now },
  };
}

/** Links the inviter copied by hand. A missing `email` matches `null`, so older invites count as links (spec 0020). */
const copiedLinkFilter = (inviterId: Types.ObjectId, now: Date) => ({
  ...openInviteFilter(inviterId, now),
  email: null,
});

/**
 * AC-6 (spec 0005). A person holds at most 5 open links. The count and the write are two steps, so
 * two creates at the same moment may reach 6; that is accepted for a family app.
 */
export async function createInvite(viewerId: string): Promise<CreatedInvite> {
  const inviterId = parseObjectId(viewerId);
  if (!inviterId) throw new DataError("NOT_FOUND");

  await connectDb();
  // Emailed invites have their own cap (spec 0020 AC-11), so only copied links count here.
  const open = await Invite.countDocuments(
    copiedLinkFilter(inviterId, new Date()),
  );
  if (open >= INVITE_OPEN_MAX) throw new DataError("INVITE_LIMIT");

  const token = generateToken();
  const now = Date.now();
  const invite = await Invite.create({
    tokenHash: hashToken(token),
    inviterId,
    createdAt: new Date(now),
    expiresAt: new Date(now + LIFETIME.inviteMs),
  });
  return { id: invite._id.toString(), token, expiresAt: invite.expiresAt };
}

/** `email` is set for an emailed invite. `sent` is false when its mail could not be sent (spec 0020 AC-12, AC-14). */
export type OpenInvite = {
  id: string;
  createdAt: Date;
  expiresAt: Date;
  email?: string;
  sent?: boolean;
};

/** AC-7 (spec 0005). Never returns a token or a hash: the raw token is not stored at all. */
export async function listOpenInvites(viewerId: string): Promise<OpenInvite[]> {
  const inviterId = parseObjectId(viewerId);
  if (!inviterId) throw new DataError("NOT_FOUND");

  await connectDb();
  const rows = await Invite.find(openInviteFilter(inviterId, new Date()), {
    createdAt: 1,
    expiresAt: 1,
    email: 1,
    emailSentAt: 1,
  })
    .sort({ createdAt: -1 })
    .lean();
  return rows.map((r) => ({
    id: r._id.toString(),
    createdAt: r.createdAt,
    expiresAt: r.expiresAt,
    ...(r.email ? { email: r.email, sent: Boolean(r.emailSentAt) } : {}),
  }));
}

/** Only the inviter, and only while the link is still unused. Anything else is NOT_FOUND. */
export async function cancelInvite(
  viewerId: string,
  inviteId: string,
): Promise<void> {
  const inviterId = parseObjectId(viewerId);
  const id = parseObjectId(inviteId);
  if (!inviterId || !id) throw new DataError("NOT_FOUND");

  await connectDb();
  const result = await Invite.updateOne(
    { _id: id, inviterId, usedAt: null, cancelledAt: null },
    { $set: { cancelledAt: new Date() } },
  );
  if (result.matchedCount === 0) throw new DataError("NOT_FOUND");
  // A cancelled invite must not hold one of a Moment's 30 places (spec 0020 AC-8).
  await Moment.updateMany(
    { pendingInviteIds: id },
    { $pull: { pendingInviteIds: id } },
  );
}

/**
 * Public. Reads a link without using it, so the sign up page can say who invited you, or why the
 * link does not work. Throws INVITE_USED, INVITE_CANCELLED, INVITE_EXPIRED or INVITE_INVALID.
 */
export async function checkInvite(
  rawToken: string,
): Promise<{ inviter: PersonView; email?: string }> {
  if (!looksLikeToken(rawToken)) throw new DataError("INVITE_INVALID");

  await connectDb();
  const invite = await Invite.findOne({
    tokenHash: hashToken(rawToken),
  }).lean();
  if (!invite) throw new DataError("INVITE_INVALID");
  throwIfUnusable(invite);

  const inviter = await User.findOne(
    { _id: invite.inviterId, ...NOT_DELETED },
    { displayName: 1 },
  ).lean();
  if (!inviter) throw new DataError("INVITE_INVALID");
  // The address the invite was mailed to, so sign up can fill it in (spec 0020 AC-7). The link is the secret.
  return {
    inviter: { id: inviter._id.toString(), displayName: inviter.displayName },
    ...(invite.email ? { email: invite.email } : {}),
  };
}

export type RedeemedInvite = { id: Types.ObjectId; inviterId: Types.ObjectId };

/**
 * Marks the invite used with one conditional update, so two people opening the same link at the
 * same moment cannot both get in. If the account then cannot be created, call `releaseInvite`.
 */
export async function redeemInvite(rawToken: string): Promise<RedeemedInvite> {
  if (!looksLikeToken(rawToken)) throw new DataError("INVITE_INVALID");

  await connectDb();
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const invite = await Invite.findOneAndUpdate(
    { tokenHash, usedAt: null, cancelledAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { projection: { inviterId: 1 } },
  );
  if (invite) return { id: invite._id, inviterId: invite.inviterId };

  // Not usable: say why. Used wins over cancelled, which wins over expired.
  const row = await Invite.findOne({ tokenHash }).lean();
  if (!row) throw new DataError("INVITE_INVALID");
  throwIfUnusable(row);
  throw new DataError("INVITE_INVALID"); // only if it became usable again in between, which cannot happen
}

/** Undo `redeemInvite` when the account could not be created. */
export async function releaseInvite(inviteId: Types.ObjectId): Promise<void> {
  await Invite.updateOne(
    { _id: inviteId },
    { $unset: { usedAt: 1, usedById: 1 } },
  );
}

export async function markInviteUsedBy(
  inviteId: Types.ObjectId,
  userId: Types.ObjectId,
): Promise<void> {
  await Invite.updateOne({ _id: inviteId }, { $set: { usedById: userId } });
}

function throwIfUnusable(invite: {
  usedAt?: Date | null;
  cancelledAt?: Date | null;
  expiresAt: Date;
}): void {
  if (invite.usedAt) throw new DataError("INVITE_USED");
  if (invite.cancelledAt) throw new DataError("INVITE_CANCELLED");
  if (invite.expiresAt.getTime() <= Date.now())
    throw new DataError("INVITE_EXPIRED");
}

// ---------------------------------------------------------------------------------------------
// Invites sent by email (spec 0020). The mail itself is sent by `invite-mail.ts`; this file owns the rules.
// ---------------------------------------------------------------------------------------------

export type InviteEmailCheck = "ok" | "exists" | "sent_today";

/**
 * The id of the confirmed account that owns this address. An unconfirmed (pending) account does not count (AC-10).
 * `includeDeleted` is for the invite check only (spec 0021 AC-16): a deleted account's address still "has an account"
 * and is never mailed. Anything that would act on the person leaves it off, so a deleted person is never found.
 */
async function confirmedUserIdByEmail(
  email: string,
  includeDeleted = false,
): Promise<Types.ObjectId | null> {
  const user = await User.findOne(
    {
      email,
      emailVerifiedAt: { $type: "date" },
      ...(includeDeleted ? {} : NOT_DELETED),
    }, // deleted:ok includeDeleted is the invite check, AC-16
    { _id: 1 },
  ).lean();
  return user?._id ?? null;
}

/**
 * The first step of every emailed invite. Refuses a bad address, counts this check toward the 10 a day (every
 * check and every send counts, so the "has an account" answer cannot be used to scan addresses, AC-11), then says
 * whether the address already has an account or was already mailed by this person today.
 */
async function checkAddress(
  inviterId: Types.ObjectId,
  rawEmail: unknown,
): Promise<{ email: string; state: InviteEmailCheck }> {
  const email = normalizeEmail(typeof rawEmail === "string" ? rawEmail : "");
  if (!isValidEmail(email)) throw new DataError("INVALID_EMAIL");

  await consumeDailyRate(
    inviteMailKey(inviterId.toString()),
    INVITE_EMAIL.dailyMax,
  );
  await connectDb();
  if (await confirmedUserIdByEmail(email, true))
    return { email, state: "exists" };

  const since = new Date(Date.now() - INVITE_EMAIL.perAddressWindowMs);
  const sent = await Invite.exists({
    inviterId,
    email,
    emailSentAt: { $gte: since },
  });
  return { email, state: sent ? "sent_today" : "ok" };
}

/** AC-4, AC-11. The check the New Moment picker runs before Share. Sends nothing and makes no invite. */
export async function checkInviteEmail(
  viewerId: string,
  rawEmail: unknown,
): Promise<{ email: string; state: InviteEmailCheck }> {
  const inviterId = parseObjectId(viewerId);
  if (!inviterId) throw new DataError("NOT_FOUND");
  return checkAddress(inviterId, rawEmail);
}

export type CreatedEmailInvite = CreatedInvite & { email: string };

/**
 * AC-2, AC-8, AC-11, AC-13. Makes an invite for one address. Refused when the address is bad, has an account,
 * was mailed today, or the person already holds 20 open emailed invites. With `momentId` (the inviter's own
 * Moment) the invite is also kept on the Moment as a pending invite, which gives no access, and the Moment's
 * 30 places are checked across Companions and both pending lists together.
 */
export async function createEmailInvite(
  viewerId: string,
  rawEmail: unknown,
  opts: { momentId?: string } = {},
): Promise<CreatedEmailInvite> {
  const inviterId = parseObjectId(viewerId);
  if (!inviterId) throw new DataError("NOT_FOUND");
  const momentId =
    opts.momentId === undefined ? null : parseObjectId(opts.momentId);
  if (opts.momentId !== undefined && !momentId)
    throw new DataError("NOT_FOUND");

  const { email, state } = await checkAddress(inviterId, rawEmail);
  if (state === "exists") throw new DataError("INVITE_EMAIL_EXISTS");
  if (state === "sent_today") throw new DataError("INVITE_ALREADY_SENT");

  const now = new Date();
  const open = await Invite.countDocuments({
    ...openInviteFilter(inviterId, now),
    email: { $ne: null },
  });
  if (open >= INVITE_EMAIL.openMax) throw new DataError("INVITE_EMAIL_LIMIT");

  if (momentId) {
    const moment = await Moment.findOne(
      { _id: momentId, authorId: inviterId },
      { companionIds: 1, pendingCompanionIds: 1, pendingInviteIds: 1 },
    ).lean();
    if (!moment) throw new DataError("NOT_FOUND");
    // A cancelled or expired invite does not hold a place.
    const live = await Invite.countDocuments({
      _id: { $in: moment.pendingInviteIds ?? [] },
      usedAt: null,
      cancelledAt: null,
      expiresAt: { $gt: now },
    });
    const taken =
      moment.companionIds.length +
      (moment.pendingCompanionIds?.length ?? 0) +
      live;
    if (taken + 1 > LIMITS.companionsMax)
      throw new DataError(
        "INVALID_MOMENT",
        `A Moment has at most ${LIMITS.companionsMax} people.`,
      );
  }

  const token = generateToken();
  const invite = await Invite.create({
    tokenHash: hashToken(token),
    inviterId,
    createdAt: now,
    expiresAt: new Date(now.getTime() + LIFETIME.inviteMs),
    email,
    ...(momentId ? { momentId } : {}),
  });
  if (momentId)
    await Moment.updateOne(
      { _id: momentId, authorId: inviterId },
      { $addToSet: { pendingInviteIds: invite._id } },
    );
  return {
    id: invite._id.toString(),
    token,
    expiresAt: invite.expiresAt,
    email,
  };
}

/** Records that the mail went out. Only then does the address count for the once a day rule. */
export async function markInviteEmailSent(inviteId: string): Promise<void> {
  const id = parseObjectId(inviteId);
  if (!id) return;
  await connectDb();
  await Invite.updateOne({ _id: id }, { $set: { emailSentAt: new Date() } });
}

/** One open emailed invite that belongs to the viewer, or NOT_FOUND. Used by Resend and Try again. */
export async function getOwnOpenEmailInvite(
  viewerId: string,
  inviteId: string,
): Promise<{ id: string; email: string; momentId?: string }> {
  const inviterId = parseObjectId(viewerId);
  const id = parseObjectId(inviteId);
  if (!inviterId || !id) throw new DataError("NOT_FOUND");
  await connectDb();
  const row = await Invite.findOne(
    {
      _id: id,
      ...openInviteFilter(inviterId, new Date()),
      email: { $ne: null },
    },
    { email: 1, momentId: 1 },
  ).lean();
  if (!row?.email) throw new DataError("NOT_FOUND");
  return {
    id: row._id.toString(),
    email: row.email,
    ...(row.momentId ? { momentId: row.momentId.toString() } : {}),
  };
}

/** The viewer's uncancelled emailed invites for one Moment, in the order made. Answers a repeat save (AC-12). */
export async function listMomentInvites(
  viewerId: string,
  momentId: string,
): Promise<Array<{ id: string; email: string; sent: boolean }>> {
  const inviterId = parseObjectId(viewerId);
  const moment = parseObjectId(momentId);
  if (!inviterId || !moment) return [];
  await connectDb();
  const rows = await Invite.find(
    { inviterId, momentId: moment, cancelledAt: null },
    { email: 1, emailSentAt: 1 },
  )
    .sort({ _id: 1 })
    .lean();
  return rows
    .filter((r) => r.email)
    .map((r) => ({
      id: r._id.toString(),
      email: r.email as string,
      sent: Boolean(r.emailSentAt),
    }));
}

/** The id of the confirmed account that owns this address, for the Add as friend button (AC-10). Null when none. */
export async function findConfirmedUserIdByEmail(
  rawEmail: unknown,
): Promise<string | null> {
  const email = normalizeEmail(typeof rawEmail === "string" ? rawEmail : "");
  if (!isValidEmail(email)) return null;
  await connectDb();
  return (await confirmedUserIdByEmail(email))?.toString() ?? null;
}
