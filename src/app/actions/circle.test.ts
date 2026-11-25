import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormState } from "@/lib/form-state";
import { MESSAGES } from "@/lib/messages";

// Circle Server Actions (spec 0005) on an in memory MongoDB, with the session and cache swapped out.

let viewerId: string | null = null;
const revalidated: unknown[][] = [];
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidated.push(args) }));
vi.mock("@/lib/session", () => ({
  verifySession: async () => {
    if (!viewerId) throw new Error("NEXT_REDIRECT");
    return { id: viewerId, displayName: "Mee Person" };
  },
}));
const sendInviteEmail = vi.fn<(mail: Record<string, unknown>) => Promise<void>>();
vi.mock("@/lib/email", () => ({
  inviteLink: (token: string) => `https://moments.test/sign-up?invite=${token}`,
  sendInviteEmail: (mail: Record<string, unknown>) => sendInviteEmail(mail),
  EmailSendError: class EmailSendError extends Error {},
}));

let server: MongoMemoryServer;
let actions: typeof import("./circle");
let data: { friends: typeof import("@/lib/data/friends"); invites: typeof import("@/lib/data/invites") };
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper spanning several models
let M: Record<"User" | "Invite" | "Friendship" | "Notification" | "LoginAttempt" | "DailyAttempt", mongoose.Model<any>>;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  actions = await import("./circle");
  data = { friends: await import("@/lib/data/friends"), invites: await import("@/lib/data/invites") };
  M = {
    User: (await import("@/models/user")).User,
    Invite: (await import("@/models/invite")).Invite,
    Friendship: (await import("@/models/friendship")).Friendship,
    Notification: (await import("@/models/notification")).Notification,
    LoginAttempt: (await import("@/models/login-attempt")).LoginAttempt,
    DailyAttempt: (await import("@/models/daily-attempt")).DailyAttempt,
  };
  await (await import("@/lib/db")).connectDb();
  await Promise.all(Object.values(M).map((m) => m.syncIndexes()));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

beforeEach(async () => {
  viewerId = null;
  sendInviteEmail.mockReset();
  sendInviteEmail.mockResolvedValue(undefined);
  revalidated.length = 0;
  await Promise.all(Object.values(M).map((m) => m.deleteMany({})));
});

async function person(username: string) {
  const user = await M.User.create({ username, displayName: username.toUpperCase(), passwordHash: "x" });
  return user._id.toString() as string;
}

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const none: FormState = {};

describe("lookupPersonAction (AC-2)", () => {
  it("finds an exact username, case insensitive, and reports where you stand", async () => {
    const me = await person("mee");
    const bob = await person("bobby");
    viewerId = me;

    const found = await actions.lookupPersonAction(none, form({ username: "BoBBy" }));
    expect(found).toMatchObject({ ok: true, person: { id: bob, displayName: "BOBBY" }, status: "none" });

    await data.friends.requestFriend(me, bob);
    expect((await actions.lookupPersonAction(none, form({ username: "bobby" }))).status).toBe("sent");
    await data.friends.respondFriend(bob, me, true);
    expect((await actions.lookupPersonAction(none, form({ username: "bobby" }))).status).toBe("accepted");
  });

  it("says it is you for your own username, and shows received requests", async () => {
    const me = await person("mee");
    const bob = await person("bobby");
    viewerId = me;
    expect(await actions.lookupPersonAction(none, form({ username: "mee" }))).toMatchObject({ status: "self" });

    await data.friends.requestFriend(bob, me);
    expect((await actions.lookupPersonAction(none, form({ username: "bobby" }))).status).toBe("received");
  });

  it("gives one wording for no match and for an invalid username", async () => {
    viewerId = await person("mee");
    const missing = await actions.lookupPersonAction(none, form({ username: "nobody1" }));
    const invalid = await actions.lookupPersonAction(none, form({ username: "!!" }));
    const empty = await actions.lookupPersonAction(none, form({}));
    expect(missing.message).toBe(MESSAGES.lookupNotFound);
    expect(invalid.message).toBe(MESSAGES.lookupNotFound);
    expect(empty.message).toBe(MESSAGES.lookupNotFound);
    expect(missing.person).toBeUndefined();
  });

  it("allows 30 lookups in 15 minutes, counting bad names, then asks to try later", async () => {
    viewerId = await person("mee");
    for (let i = 0; i < 30; i++) {
      expect((await actions.lookupPersonAction(none, form({ username: "nobody1" }))).message).toBe(MESSAGES.lookupNotFound);
    }
    const refused = await actions.lookupPersonAction(none, form({ username: "nobody1" }));
    expect(refused.message).toBe(MESSAGES.lookupThrottled);
    expect(await M.LoginAttempt.countDocuments({ key: `lookup:${viewerId}` })).toBe(30);
  });

  it("is refused without a session", async () => {
    await expect(actions.lookupPersonAction(none, form({ username: "mee" }))).rejects.toThrow("NEXT_REDIRECT");
    expect(await M.LoginAttempt.countDocuments({})).toBe(0);
  });
});

describe("requests (AC-3, AC-10)", () => {
  it("sends a request, tells the other person, and the other person accepts", async () => {
    const me = await person("mee");
    const bob = await person("bobby");

    viewerId = me;
    expect(await actions.sendRequestAction(none, form({ personId: bob }))).toMatchObject({ ok: true, status: "sent" });
    expect(await M.Notification.countDocuments({ recipientId: bob, type: "friend_request" })).toBe(1);
    expect(revalidated).toContainEqual(["/", "layout"]);

    viewerId = bob;
    expect(await actions.respondRequestAction(none, form({ personId: me, accept: "true" }))).toMatchObject({
      ok: true,
      status: "accepted",
    });
    expect(await data.friends.friendStatusWith(me, bob)).toBe("accepted");
  });

  it("makes you friends at once when the other person already asked you", async () => {
    const me = await person("mee");
    const bob = await person("bobby");
    await data.friends.requestFriend(bob, me);
    viewerId = me;
    expect(await actions.sendRequestAction(none, form({ personId: bob }))).toMatchObject({
      ok: true,
      status: "accepted",
      message: MESSAGES.nowFriends,
    });
    expect(await M.Friendship.countDocuments({})).toBe(1);
  });

  it("declining tells nobody, and cancelling removes your own request", async () => {
    const me = await person("mee");
    const bob = await person("bobby");
    const cat = await person("catty");
    await data.friends.requestFriend(bob, me);
    await data.friends.requestFriend(me, cat);
    const before = await M.Notification.countDocuments({});

    viewerId = me;
    expect(await actions.respondRequestAction(none, form({ personId: bob, accept: "false" }))).toMatchObject({
      ok: true,
      status: "none",
    });
    expect(await M.Notification.countDocuments({})).toBe(before);
    expect(await actions.cancelRequestAction(none, form({ personId: cat }))).toMatchObject({ ok: true });
    expect(await M.Friendship.countDocuments({})).toBe(0);
  });

  it("refuses the 11th new request in 15 minutes", async () => {
    viewerId = await person("mee");
    for (let i = 0; i < 10; i++) {
      const other = await person(`other${i}`);
      expect((await actions.sendRequestAction(none, form({ personId: other }))).status).toBe("sent");
    }
    const eleventh = await person("other10");
    const refused = await actions.sendRequestAction(none, form({ personId: eleventh }));
    expect(refused.message).toBe(MESSAGES.requestThrottled);
    expect(await data.friends.friendStatusWith(viewerId, eleventh)).toBe("none");
  });

  it("cannot accept a request that was not sent to you, and asks the page to refresh", async () => {
    const me = await person("mee");
    const bob = await person("bobby");
    viewerId = me;
    await actions.sendRequestAction(none, form({ personId: bob }));

    // The sender cannot accept their own request, and a third person cannot either.
    expect(await actions.respondRequestAction(none, form({ personId: bob, accept: "true" }))).toMatchObject({ stale: true });
    viewerId = await person("third");
    expect(await actions.respondRequestAction(none, form({ personId: me, accept: "true" }))).toMatchObject({
      stale: true,
      message: MESSAGES.stale,
    });
    expect(await data.friends.friendStatusWith(me, bob)).toBe("sent");
  });

  it("treats a request to yourself or to nobody as not found, and takes the asker from the session", async () => {
    const me = await person("mee");
    const bob = await person("bobby");
    viewerId = me;
    expect((await actions.sendRequestAction(none, form({ personId: me }))).message).toBe(MESSAGES.lookupNotFound);
    expect((await actions.sendRequestAction(none, form({ personId: "nope" }))).message).toBe(MESSAGES.lookupNotFound);

    // A posted "viewerId" or "requesterId" is ignored: the request is still from the session user.
    await actions.sendRequestAction(none, form({ personId: bob, viewerId: bob, requesterId: bob }));
    const row = await M.Friendship.findOne({}).lean();
    expect(row.requesterId.toString()).toBe(me);
  });

  it("says already in your Circle when asking an existing friend", async () => {
    const me = await person("mee");
    const bob = await person("bobby");
    await data.friends.requestFriend(me, bob);
    await data.friends.respondFriend(bob, me, true);
    viewerId = me;
    expect(await actions.sendRequestAction(none, form({ personId: bob }))).toMatchObject({
      ok: true,
      status: "accepted",
      message: MESSAGES.alreadyFriends,
    });
  });

  it("refuses every action without a session", async () => {
    const calls = [
      () => actions.sendRequestAction(none, form({ personId: "x" })),
      () => actions.respondRequestAction(none, form({ personId: "x", accept: "true" })),
      () => actions.cancelRequestAction(none, form({ personId: "x" })),
      () => actions.unfriendAction(none, form({ personId: "x" })),
      () => actions.createInviteAction(),
      () => actions.cancelInviteAction(none, form({ inviteId: "x" })),
    ];
    for (const call of calls) await expect(call()).rejects.toThrow("NEXT_REDIRECT");
  });
});

describe("unfriendAction (AC-5)", () => {
  it("removes the friendship for both people and leaves a second attempt as stale", async () => {
    const me = await person("mee");
    const bob = await person("bobby");
    await data.friends.requestFriend(me, bob);
    await data.friends.respondFriend(bob, me, true);

    viewerId = me;
    expect(await actions.unfriendAction(none, form({ personId: bob }))).toMatchObject({ ok: true, message: MESSAGES.unfriended });
    expect(await data.friends.listFriends(bob)).toEqual([]);
    expect(await actions.unfriendAction(none, form({ personId: bob }))).toMatchObject({ stale: true });
  });
});

describe("invites (AC-6, AC-7, AC-10)", () => {
  it("makes a link from APP_URL once, and the open list never shows it", async () => {
    const me = await person("mee");
    viewerId = me;
    const made = await actions.createInviteAction();
    expect(made.ok).toBe(true);
    expect(made.link).toMatch(/^https:\/\/moments\.test\/sign-up\?invite=[A-Za-z0-9_-]{20,}$/);
    const days = (new Date(made.expiresAt!).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);

    const token = new URL(made.link!).searchParams.get("invite")!;
    const open = await data.invites.listOpenInvites(me);
    expect(open).toHaveLength(1);
    expect(JSON.stringify(open)).not.toContain(token);
    expect((await data.invites.checkInvite(token)).inviter.id).toBe(me);
  });

  it("refuses a sixth open link with a clear message, until one is cancelled", async () => {
    viewerId = await person("mee");
    for (let i = 0; i < 5; i++) expect((await actions.createInviteAction()).ok).toBe(true);
    const refused = await actions.createInviteAction();
    expect(refused).toEqual({ message: MESSAGES.inviteLimit });

    const [first] = await data.invites.listOpenInvites(viewerId);
    expect(await actions.cancelInviteAction(none, form({ inviteId: first.id }))).toMatchObject({ ok: true });
    expect((await actions.createInviteAction()).ok).toBe(true);
  });

  it("will not cancel someone else link, and a cancelled link says so", async () => {
    const me = await person("mee");
    const other = await person("other");
    viewerId = me;
    const made = await actions.createInviteAction();
    const token = new URL(made.link!).searchParams.get("invite")!;
    const [{ id }] = await data.invites.listOpenInvites(me);

    viewerId = other;
    expect(await actions.cancelInviteAction(none, form({ inviteId: id }))).toMatchObject({ stale: true });
    expect(await data.invites.listOpenInvites(me)).toHaveLength(1);

    viewerId = me;
    expect(await actions.cancelInviteAction(none, form({ inviteId: id }))).toMatchObject({ ok: true });
    await expect(data.invites.checkInvite(token)).rejects.toMatchObject({ code: "INVITE_CANCELLED" });
  });

  it("lets a signed in person look at a link without using it up (AC-8)", async () => {
    const me = await person("mee");
    const bob = await person("bobby");
    viewerId = me;
    const token = new URL((await actions.createInviteAction()).link!).searchParams.get("invite")!;

    viewerId = bob;
    expect((await data.invites.checkInvite(token)).inviter.id).toBe(me);
    expect((await data.invites.checkInvite(token)).inviter.id).toBe(me); // still works
    expect(await data.friends.friendStatusWith(bob, me)).toBe("none");
    expect(await actions.sendRequestAction(none, form({ personId: me }))).toMatchObject({ status: "sent" });
    expect((await data.invites.listOpenInvites(me)).length).toBe(1); // not used
  });
});

// Spec 0020: invites sent by email.
async function withEmail(username: string, email: string, confirmed = true) {
  const user = await M.User.create({
    username,
    displayName: username.toUpperCase(),
    passwordHash: "x",
    email,
    ...(confirmed ? { emailVerifiedAt: new Date() } : {}),
  });
  return user._id.toString() as string;
}

describe("sendInviteEmailAction (spec 0020 AC-2, AC-10, AC-11, AC-13)", () => {
  it("sends the first email from the signed in person and says where it went", async () => {
    viewerId = await person("mee");
    const state = await actions.sendInviteEmailAction(none, form({ email: " Pal@Example.com " }));
    expect(state).toMatchObject({ ok: true, sentTo: "pal@example.com", message: "Invite sent to pal@example.com." });
    expect(state.expiresAt).toBeTruthy();
    expect(sendInviteEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "pal@example.com", inviterName: "Mee Person" }));
    expect(revalidated.length).toBeGreaterThan(0);
  });

  it("refuses a bad address next to the field and sends nothing", async () => {
    viewerId = await person("mee");
    const state = await actions.sendInviteEmailAction(none, form({ email: "nope" }));
    expect(state.errors?.email).toBe(MESSAGES.inviteEmailInvalid);
    expect(state.values?.email).toBe("nope");
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });

  it("says they already have an account and offers Add as friend, without naming them", async () => {
    viewerId = await person("mee");
    await withEmail("pal", "pal@example.com");
    const state = await actions.sendInviteEmailAction(none, form({ email: "pal@example.com" }));
    expect(state).toMatchObject({ message: MESSAGES.inviteEmailExists, hasAccount: true });
    expect(JSON.stringify(state)).not.toMatch(/PAL|"pal"/);
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });

  it("refuses a second invite to the same address the same day, and the 11th a day", async () => {
    viewerId = await person("mee");
    await actions.sendInviteEmailAction(none, form({ email: "pal@example.com" }));
    expect((await actions.sendInviteEmailAction(none, form({ email: "pal@example.com" }))).message).toBe(MESSAGES.inviteEmailAlreadySent);
    // One check was used above (a refusal counts too). Nine more fill the day, the next is refused.
    for (let i = 0; i < 8; i += 1) await actions.sendInviteEmailAction(none, form({ email: `p${i}@example.com` }));
    expect((await actions.sendInviteEmailAction(none, form({ email: "last@example.com" }))).message).toBe(MESSAGES.inviteEmailThrottled);
  });

  it("shows a failure to send and leaves nothing open", async () => {
    viewerId = await person("mee");
    sendInviteEmail.mockRejectedValueOnce(new Error("down"));
    const state = await actions.sendInviteEmailAction(none, form({ email: "pal@example.com" }));
    expect(state.message).toBe(MESSAGES.inviteEmailFailed);
    expect(await data.invites.listOpenInvites(viewerId)).toHaveLength(0);
  });
});

describe("addFriendByEmailAction (AC-10)", () => {
  it("sends a normal friend request to the confirmed account that owns the address", async () => {
    const me = await person("mee");
    const pal = await withEmail("pal", "pal@example.com");
    viewerId = me;
    const state = await actions.addFriendByEmailAction(none, form({ email: "Pal@example.com" }));
    expect(state).toMatchObject({ ok: true, status: "sent" });
    expect(state.person).toBeUndefined();
    expect(await data.friends.friendStatusWith(me, pal)).toBe("sent");
  });

  it("treats an unconfirmed account and an unknown address the same, as not found", async () => {
    viewerId = await person("mee");
    await withEmail("waiting", "waiting@example.com", false);
    expect((await actions.addFriendByEmailAction(none, form({ email: "waiting@example.com" }))).message).toBe(MESSAGES.lookupNotFound);
    expect((await actions.addFriendByEmailAction(none, form({ email: "nobody@example.com" }))).message).toBe(MESSAGES.lookupNotFound);
  });
});

describe("checkInviteEmailAction (AC-4, AC-11)", () => {
  it("answers ok, invalid, exists and sent_today, and counts each check", async () => {
    viewerId = await person("mee");
    await withEmail("pal", "pal@example.com");
    expect(await actions.checkInviteEmailAction("new@example.com")).toEqual({ email: "new@example.com", state: "ok" });
    expect((await actions.checkInviteEmailAction("bad")).state).toBe("invalid");
    expect((await actions.checkInviteEmailAction("PAL@example.com")).state).toBe("exists");
    // Sent invites mark the address.
    await actions.sendInviteEmailAction(none, form({ email: "sent@example.com" }));
    expect((await actions.checkInviteEmailAction("sent@example.com")).state).toBe("sent_today");
    // The check itself sends nothing and makes no invite.
    expect(sendInviteEmail).toHaveBeenCalledTimes(1);
    expect(await M.DailyAttempt.countDocuments()).toBeGreaterThanOrEqual(4);
  });

  it("is throttled after the day's 10", async () => {
    viewerId = await person("mee");
    for (let i = 0; i < 10; i += 1) await actions.checkInviteEmailAction(`p${i}@example.com`);
    expect((await actions.checkInviteEmailAction("more@example.com")).state).toBe("throttled");
  });
});

describe("resendInviteEmailAction (AC-12, AC-14)", () => {
  it("only works for the inviter, and refuses within a day of a sent invite", async () => {
    const me = await person("mee");
    const other = await person("other");
    viewerId = me;
    await actions.sendInviteEmailAction(none, form({ email: "pal@example.com" }));
    const [{ id }] = await data.invites.listOpenInvites(me);

    expect((await actions.resendInviteEmailAction(none, form({ inviteId: id }))).message).toBe(MESSAGES.inviteEmailAlreadySent);

    viewerId = other;
    expect(await actions.resendInviteEmailAction(none, form({ inviteId: id }))).toMatchObject({ stale: true });
  });
});
