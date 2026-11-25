import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isDataError } from "./errors";

// Spec 0020: invites sent by email. Real in memory MongoDB; the mail service and photo storage are replaced.

const sendInviteEmail = vi.fn<(mail: Record<string, unknown>) => Promise<void>>();
const readObject = vi.fn<(key: string) => Promise<Buffer>>();

vi.mock("@/lib/email", () => ({
  sendInviteEmail: (mail: Record<string, unknown>) => sendInviteEmail(mail),
  EmailSendError: class EmailSendError extends Error {},
}));
vi.mock("@/lib/storage", () => ({
  objectSize: async () => 1000,
  deleteObjects: async () => undefined,
  readObject: (key: string) => readObject(key),
}));

let server: MongoMemoryServer;
let account: typeof import("./account");
let users: typeof import("./users");
let invites: typeof import("./invites");
let mail: typeof import("./invite-mail");
let tags: typeof import("./tags");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "Invite" | "Moment" | "Keepsake" | "Friendship" | "Notification" | "DailyAttempt" | "EmailToken", mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  account = await import("./account");
  users = await import("./users");
  invites = await import("./invites");
  mail = await import("./invite-mail");
  tags = await import("./tags");
  M = {
    User: (await import("@/models/user")).User,
    Invite: (await import("@/models/invite")).Invite,
    Moment: (await import("@/models/moment")).Moment,
    Keepsake: (await import("@/models/keepsake")).Keepsake,
    Friendship: (await import("@/models/friendship")).Friendship,
    Notification: (await import("@/models/notification")).Notification,
    DailyAttempt: (await import("@/models/daily-attempt")).DailyAttempt,
    EmailToken: (await import("@/models/email-token")).EmailToken,
  };
  await (await import("@/lib/db")).connectDb();
  await Promise.all(Object.values(M).map((m) => m.syncIndexes()));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
  sendInviteEmail.mockReset();
  sendInviteEmail.mockResolvedValue(undefined);
  readObject.mockReset();
});

const password = "correct horse battery";
const code = (c: string) => (e: unknown) => isDataError(e, c as never);

const signUp = (username: string, email: string, inviteToken?: string) =>
  users.createUser({ username, displayName: username.toUpperCase(), password, email, inviteToken });

/** Sign up and confirm the email, so the account is active. */
async function activeUser(username: string, email = `${username}@example.com`) {
  const created = await signUp(username, email);
  const { token } = await account.startVerification(created.id);
  await account.verifyEmail(token);
  return created;
}

async function makeMoment(authorId: string, extra: Record<string, unknown> = {}) {
  return M.Moment.create({
    title: "Beach day",
    eventDate: "2019-06-12",
    eventSortKey: new Date("2019-06-12T00:00:00Z"),
    authorId,
    companionIds: [authorId],
    createdAt: new Date(),
    ...extra,
  });
}

async function addPhoto(momentId: string, authorId: string) {
  return M.Keepsake.create({
    momentId,
    echoId: null,
    uploaderId: authorId,
    key: `moments/${momentId}/a.jpg`,
    thumbKey: `moments/${momentId}/a-thumb.jpg`,
    width: 100,
    height: 100,
    bytes: 1000,
  });
}

describe("createEmailInvite (AC-2, AC-11, AC-13)", () => {
  it("stores the address in lower case, keeps only a hash, and lasts 7 days", async () => {
    const inviter = await activeUser("inviter");
    const before = Date.now();
    const invite = await invites.createEmailInvite(inviter.id, "  New.Person@Example.COM ");

    expect(invite.email).toBe("new.person@example.com");
    expect(invite.expiresAt.getTime()).toBeGreaterThan(before + 6.9 * 24 * 60 * 60 * 1000);
    const row = await M.Invite.findById(invite.id).lean();
    expect(row.email).toBe("new.person@example.com");
    expect(row.tokenHash).not.toBe(invite.token);
    expect(JSON.stringify(row)).not.toContain(invite.token);
    expect(row.emailSentAt).toBeUndefined();
  });

  it("refuses an address that is not an email, and makes no invite", async () => {
    const inviter = await activeUser("inviter");
    await expect(invites.createEmailInvite(inviter.id, "not an email")).rejects.toSatisfy(code("INVALID_EMAIL"));
    await expect(invites.createEmailInvite(inviter.id, "a\r\nBcc: x@y.com")).rejects.toSatisfy(code("INVALID_EMAIL"));
    expect(await M.Invite.countDocuments()).toBe(0);
  });

  it("refuses an address with a confirmed account, but not one with an unconfirmed account (AC-10)", async () => {
    const inviter = await activeUser("inviter");
    await activeUser("friend", "friend@example.com");
    await signUp("waiting", "waiting@example.com"); // pending: never confirmed

    await expect(invites.createEmailInvite(inviter.id, "Friend@Example.com")).rejects.toSatisfy(code("INVITE_EMAIL_EXISTS"));
    await expect(invites.createEmailInvite(inviter.id, "waiting@example.com")).resolves.toMatchObject({ email: "waiting@example.com" });
  });

  it("allows one sent invite per address per day, and counts only invites that were really sent", async () => {
    const inviter = await activeUser("inviter");
    const first = await invites.createEmailInvite(inviter.id, "pal@example.com");
    // Not marked sent yet (the mail failed), so a second try for the same address is allowed.
    const second = await invites.createEmailInvite(inviter.id, "pal@example.com");
    await invites.markInviteEmailSent(second.id);
    await expect(invites.createEmailInvite(inviter.id, "pal@example.com")).rejects.toSatisfy(code("INVITE_ALREADY_SENT"));
    expect(first.id).not.toBe(second.id);

    // Another inviter is not held back by this one.
    const other = await activeUser("other");
    await expect(invites.createEmailInvite(other.id, "pal@example.com")).resolves.toBeTruthy();
  });

  it("counts every check and every send toward 10 a day", async () => {
    const inviter = await activeUser("inviter");
    for (let i = 0; i < 10; i += 1) await invites.checkInviteEmail(inviter.id, `p${i}@example.com`);
    await expect(invites.checkInviteEmail(inviter.id, "p10@example.com")).rejects.toSatisfy(code("THROTTLED"));
    // The refused call took its own row back, so the count stays at 10 and does not creep.
    expect(await M.DailyAttempt.countDocuments()).toBe(10);
    // An "already has an account" answer counts too, so it cannot be used to scan addresses.
  });

  it("counts a has account answer toward the day as well", async () => {
    const inviter = await activeUser("inviter");
    await activeUser("friend", "friend@example.com");
    for (let i = 0; i < 10; i += 1) {
      expect((await invites.checkInviteEmail(inviter.id, "friend@example.com")).state).toBe("exists");
    }
    await expect(invites.checkInviteEmail(inviter.id, "friend@example.com")).rejects.toSatisfy(code("THROTTLED"));
  });

  it("allows 20 open emailed invites, separate from the 5 copied links", async () => {
    const inviter = await activeUser("inviter");
    const now = Date.now();
    await M.Invite.insertMany(
      Array.from({ length: 20 }, (_, i) => ({
        tokenHash: `h${i}`,
        inviterId: inviter.id,
        email: `old${i}@example.com`,
        createdAt: new Date(now),
        expiresAt: new Date(now + 60_000),
      })),
    );
    await expect(invites.createEmailInvite(inviter.id, "one-more@example.com")).rejects.toSatisfy(code("INVITE_EMAIL_LIMIT"));
    // Twenty emailed invites do not use up the copied link cap.
    await expect(invites.createInvite(inviter.id)).resolves.toBeTruthy();
  });

  it("does not let emailed invites count toward the 5 copied links", async () => {
    const inviter = await activeUser("inviter");
    for (let i = 0; i < 5; i += 1) await invites.createEmailInvite(inviter.id, `e${i}@example.com`);
    for (let i = 0; i < 5; i += 1) await invites.createInvite(inviter.id);
    await expect(invites.createInvite(inviter.id)).rejects.toSatisfy(code("INVITE_LIMIT"));
  });
});

describe("pending invites on a Moment (AC-8)", () => {
  it("keeps the invite on the author's Moment, with no access", async () => {
    const author = await activeUser("author");
    const moment = await makeMoment(author.id);
    const invite = await invites.createEmailInvite(author.id, "pal@example.com", { momentId: moment.id });

    const row = await M.Moment.findById(moment.id).lean();
    expect(row.pendingInviteIds.map(String)).toEqual([invite.id]);
    expect(row.companionIds.map(String)).toEqual([author.id]);
    expect((await M.Invite.findById(invite.id).lean()).momentId.toString()).toBe(moment.id);
  });

  it("refuses someone else's Moment", async () => {
    const author = await activeUser("author");
    const stranger = await activeUser("stranger");
    const moment = await makeMoment(author.id);
    await expect(invites.createEmailInvite(stranger.id, "pal@example.com", { momentId: moment.id })).rejects.toSatisfy(code("NOT_FOUND"));
    expect((await M.Moment.findById(moment.id).lean()).pendingInviteIds).toHaveLength(0);
  });

  it("counts Companions, pending friends and live invites together against 30, and ignores dead ones", async () => {
    const author = await activeUser("author");
    const ids = Array.from({ length: 27 }, () => new mongoose.Types.ObjectId());
    const moment = await makeMoment(author.id, { companionIds: [author.id, ...ids.slice(0, 20)], pendingCompanionIds: ids.slice(20) });
    // 1 + 20 + 7 = 28 places taken. Two more fit.
    await invites.createEmailInvite(author.id, "a@example.com", { momentId: moment.id });
    const b = await invites.createEmailInvite(author.id, "b@example.com", { momentId: moment.id });
    await expect(invites.createEmailInvite(author.id, "c@example.com", { momentId: moment.id })).rejects.toSatisfy(code("INVALID_MOMENT"));

    // A cancelled invite is pulled off the Moment and gives its place back.
    await invites.cancelInvite(author.id, b.id);
    expect((await M.Moment.findById(moment.id).lean()).pendingInviteIds).toHaveLength(1);
    await expect(invites.createEmailInvite(author.id, "c@example.com", { momentId: moment.id })).resolves.toBeTruthy();

    // An expired one stops counting even though its id is still listed.
    await M.Invite.updateOne({ email: "a@example.com" }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(invites.createEmailInvite(author.id, "d@example.com", { momentId: moment.id })).resolves.toBeTruthy();
  });
});

describe("sign up and confirmation (AC-7, AC-8, AC-9)", () => {
  it("tells sign up which address the invite was mailed to", async () => {
    const inviter = await activeUser("inviter");
    const invite = await invites.createEmailInvite(inviter.id, "pal@example.com");
    expect((await invites.checkInvite(invite.token)).email).toBe("pal@example.com");
    const copied = await invites.createInvite(inviter.id);
    expect((await invites.checkInvite(copied.token)).email).toBeUndefined();
  });

  it("makes the invitee a Companion of the Moment once they confirm, and tells the inviter once", async () => {
    const author = await activeUser("author");
    const moment = await makeMoment(author.id);
    const invite = await invites.createEmailInvite(author.id, "newbie@example.com", { momentId: moment.id });

    const newcomer = await signUp("newbie", "newbie@example.com", invite.token);
    // Signed up but not confirmed: no access yet.
    let row = await M.Moment.findById(moment.id).lean();
    expect(row.companionIds.map(String)).toEqual([author.id]);
    expect(row.pendingInviteIds).toHaveLength(1);

    const { token } = await account.startVerification(newcomer.id);
    await account.verifyEmail(token);

    row = await M.Moment.findById(moment.id).lean();
    expect(row.companionIds.map(String).sort()).toEqual([author.id, newcomer.id].sort());
    expect(row.pendingInviteIds).toHaveLength(0);
    expect(await M.Friendship.countDocuments({ status: "accepted" })).toBe(1);
    // AC-9: "joined from your invite" replaces "accepted your friend request".
    expect(await M.Notification.countDocuments({ recipientId: author.id, type: "invite_accepted", actorId: newcomer.id })).toBe(1);
    expect(await M.Notification.countDocuments({ recipientId: author.id, type: "friend_accepted" })).toBe(0);
    expect(await M.Notification.countDocuments({ recipientId: newcomer.id, type: "tagged_companion", momentId: moment._id })).toBe(1);
  });

  it("does nothing the second time and does not fail when the Moment was deleted", async () => {
    const author = await activeUser("author");
    const moment = await makeMoment(author.id);
    const invite = await invites.createEmailInvite(author.id, "newbie@example.com", { momentId: moment.id });
    const newcomer = await signUp("newbie", "newbie@example.com", invite.token);
    const { token } = await account.startVerification(newcomer.id);
    await account.verifyEmail(token);

    await tags.resolveInviteTag(new mongoose.Types.ObjectId(invite.id), new mongoose.Types.ObjectId(newcomer.id));
    expect(await M.Notification.countDocuments({ type: "tagged_companion" })).toBe(1);

    // Deleted Moment: a second invitee confirms and nothing breaks.
    const gone = await makeMoment(author.id);
    const second = await invites.createEmailInvite(author.id, "later@example.com", { momentId: gone.id });
    await M.Moment.deleteOne({ _id: gone._id });
    const later = await signUp("later", "later@example.com", second.token);
    const again = await account.startVerification(later.id);
    await expect(account.verifyEmail(again.token)).resolves.toBeTruthy();
  });

  it("keeps the usual friend notice for a copied link", async () => {
    const inviter = await activeUser("inviter");
    const copied = await invites.createInvite(inviter.id);
    const newcomer = await signUp("newbie", "newbie@example.com", copied.token);
    const { token } = await account.startVerification(newcomer.id);
    await account.verifyEmail(token);
    expect(await M.Notification.countDocuments({ recipientId: inviter.id, type: "friend_accepted" })).toBe(1);
    expect(await M.Notification.countDocuments({ type: "invite_accepted" })).toBe(0);
  });
});

describe("sending the mail (AC-2, AC-5, AC-6, AC-12)", () => {
  const viewerOf = (u: { id: string }) => ({ id: u.id, displayName: "Abhi Khadanga" });

  it("sends the first email with no Moment and marks the address as sent", async () => {
    const inviter = await activeUser("inviter");
    const out = await mail.sendEmailInvite(viewerOf(inviter), "Pal@Example.com");

    expect(out.status).toBe("sent");
    expect(sendInviteEmail).toHaveBeenCalledTimes(1);
    const sent = sendInviteEmail.mock.calls[0][0];
    expect(sent).toMatchObject({ to: "pal@example.com", inviterName: "Abhi Khadanga" });
    expect(sent.momentDate).toBeUndefined();
    expect(sent.photo).toBeUndefined();
    expect(typeof sent.token).toBe("string");
    expect((await M.Invite.findOne({ email: "pal@example.com" }).lean()).emailSentAt).toBeInstanceOf(Date);
  });

  it("leaves no open invite when the first email cannot be sent, and the address is not counted as sent", async () => {
    const inviter = await activeUser("inviter");
    sendInviteEmail.mockRejectedValueOnce(new Error("boom"));
    const out = await mail.sendEmailInvite(viewerOf(inviter), "pal@example.com");
    expect(out).toMatchObject({ status: "failed", email: "pal@example.com" });
    expect(await M.Invite.countDocuments({ cancelledAt: null })).toBe(0);
    // Trying again at once works: nothing was sent.
    expect((await mail.sendEmailInvite(viewerOf(inviter), "pal@example.com")).status).toBe("sent");
  });

  it("does not mail an address that already has an account", async () => {
    const inviter = await activeUser("inviter");
    await activeUser("friend", "friend@example.com");
    const out = await mail.sendEmailInvite(viewerOf(inviter), "friend@example.com");
    expect(out.status).toBe("exists");
    expect(sendInviteEmail).not.toHaveBeenCalled();
    expect(await M.Invite.countDocuments()).toBe(0);
  });

  it("sends the Moment version with its date and a blurred first photo", async () => {
    const author = await activeUser("author");
    const moment = await makeMoment(author.id);
    await addPhoto(moment.id, author.id);
    const jpeg = await sharp({ create: { width: 200, height: 120, channels: 3, background: { r: 200, g: 80, b: 20 } } }).jpeg().toBuffer();
    readObject.mockResolvedValue(jpeg);

    const [out] = await mail.sendMomentInvites(viewerOf(author), moment.id, ["Pal@example.com"]);
    expect(out.status).toBe("sent");
    const sent = sendInviteEmail.mock.calls[0][0];
    expect(typeof sent.momentDate).toBe("string");
    expect(sent.momentDate).toContain("2019");
    const photo = sent.photo as Buffer;
    expect(Buffer.isBuffer(photo)).toBe(true);
    expect([photo[0], photo[1]]).toEqual([0xff, 0xd8]); // a JPEG
    // It read the small copy, never the original.
    expect(readObject).toHaveBeenCalledWith(expect.stringContaining("a-thumb.jpg"));
  });

  it("leaves the picture out when the Moment has no photo, or the photo cannot be read", async () => {
    const author = await activeUser("author");
    const noPhoto = await makeMoment(author.id);
    await mail.sendMomentInvites(viewerOf(author), noPhoto.id, ["a@example.com"]);
    expect(sendInviteEmail.mock.calls[0][0].photo).toBeUndefined();
    expect(sendInviteEmail.mock.calls[0][0].momentDate).toBeTruthy();

    const withPhoto = await makeMoment(author.id);
    await addPhoto(withPhoto.id, author.id);
    readObject.mockRejectedValue(new Error("storage down"));
    const [out] = await mail.sendMomentInvites(viewerOf(author), withPhoto.id, ["b@example.com"]);
    expect(out.status).toBe("sent");
    expect(sendInviteEmail.mock.calls[1][0].photo).toBeUndefined();
  });

  it("keeps the invite when the Moment mail fails, and Try again replaces it", async () => {
    const author = await activeUser("author");
    const moment = await makeMoment(author.id);
    sendInviteEmail.mockRejectedValueOnce(new Error("boom"));

    const [out] = await mail.sendMomentInvites(viewerOf(author), moment.id, ["pal@example.com"]);
    expect(out.status).toBe("failed");
    const failedId = out.status === "failed" ? out.inviteId : undefined;
    expect(failedId).toBeTruthy();
    expect((await M.Moment.findById(moment.id).lean()).pendingInviteIds.map(String)).toEqual([failedId]);

    const retry = await mail.resendEmailInvite(viewerOf(author), failedId!);
    expect(retry.status).toBe("sent");
    const row = await M.Moment.findById(moment.id).lean();
    expect(row.pendingInviteIds).toHaveLength(1);
    expect(row.pendingInviteIds.map(String)).not.toContain(failedId);
    expect((await M.Invite.findById(failedId).lean()).cancelledAt).toBeInstanceOf(Date);
  });

  it("sends nothing again on a repeat save of the same Moment", async () => {
    const author = await activeUser("author");
    const moment = await makeMoment(author.id);
    await mail.sendMomentInvites(viewerOf(author), moment.id, ["pal@example.com"]);
    const again = await mail.sendMomentInvites(viewerOf(author), moment.id, ["pal@example.com"]);
    expect(sendInviteEmail).toHaveBeenCalledTimes(1);
    expect(again).toHaveLength(1);
    expect(again[0].status).toBe("sent");
  });

  it("refuses Resend within a day of a sent invite", async () => {
    const inviter = await activeUser("inviter");
    const first = await mail.sendEmailInvite(viewerOf(inviter), "pal@example.com");
    const id = first.status === "sent" ? first.inviteId : "";
    const again = await mail.resendEmailInvite(viewerOf(inviter), id);
    expect(again.status).toBe("already_sent");
    expect(sendInviteEmail).toHaveBeenCalledTimes(1);
    // The old invite still works: nothing was cancelled.
    expect((await M.Invite.findById(id).lean()).cancelledAt).toBeUndefined();
  });

  it("only lets the inviter resend their own invite", async () => {
    const inviter = await activeUser("inviter");
    const other = await activeUser("other");
    const first = await mail.sendEmailInvite(viewerOf(inviter), "pal@example.com");
    const id = first.status === "sent" ? first.inviteId : "";
    await expect(mail.resendEmailInvite(viewerOf(other), id)).rejects.toSatisfy(code("NOT_FOUND"));
  });
});
