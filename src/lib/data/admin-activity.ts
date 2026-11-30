import "server-only";
import { connectDb } from "@/lib/db";
import { AuditEvent } from "@/models/audit-event";
import { User } from "@/models/user";
import { requireAdminOnly } from "./admin-console";
import type { AuditKind } from "./audit-rules";
import { parseObjectId } from "./ids";
import { DataError } from "./errors";
import type { Actor } from "./retention";

// Plain, readable people activity for the admin console. Reads only. Built from the audit log (sign in, sign out,
// failed sign in, deletes, restores) plus the account's own created date for "Signed up". No content, no email
// addresses, no tokens: the audit lines hold none of them.

const PERSON_KINDS: AuditKind[] = [
  "user.sign_in",
  "user.sign_in_failed",
  "user.sign_out",
  "content.deleted",
  "account.deleted",
  "account.restored",
  "item.restored",
];

export type ActivityTone = "ok" | "bad" | "plain";

export type ActivityLine = {
  key: string;
  at: Date;
  /** The person, for the home feed. Empty on a person's own page. */
  who: { id: string; name: string } | null;
  /** A sentence without the name, such as "signed in". */
  text: string;
  tone: ActivityTone;
  ip: string | null;
  userAgent: string | null;
};

function describe(
  kind: string,
  targetKind: string | null,
  actorKind: string,
  detail: string | null,
): { text: string; tone: ActivityTone } {
  const byAdmin = actorKind === "admin";
  const thing =
    targetKind === "echo"
      ? "an Echo"
      : targetKind === "keepsake"
        ? "a photo"
        : "a Moment";
  switch (kind) {
    case "user.sign_in":
      return { text: "signed in", tone: "ok" };
    case "user.sign_in_failed": {
      const why = /state=pending/.test(detail ?? "")
        ? " (email not confirmed yet)"
        : /state=deleted/.test(detail ?? "")
          ? " (account is deleted)"
          : " (wrong password)";
      return { text: `had a failed sign in${why}`, tone: "bad" };
    }
    case "user.sign_out":
      return { text: "signed out", tone: "plain" };
    case "content.deleted":
      return {
        text: byAdmin ? `had ${thing} deleted by an admin` : `deleted ${thing}`,
        tone: "plain",
      };
    case "account.deleted":
      return { text: "deleted their account", tone: "bad" };
    case "account.restored":
      return {
        text: byAdmin
          ? "had their account restored by an admin"
          : "restored their account",
        tone: "ok",
      };
    case "item.restored":
      return { text: "had a deleted item restored by an admin", tone: "ok" };
    default:
      return { text: kind, tone: "plain" };
  }
}

type Line = {
  seq: number;
  at: Date;
  kind: string;
  actor?: { kind: string; id?: unknown; name?: string | null } | null;
  target?: { kind?: string | null } | null;
  detail?: string | null;
  ip?: string | null;
  userAgent?: string | null;
};

function toLine(line: Line, who: ActivityLine["who"]): ActivityLine {
  const { text, tone } = describe(
    line.kind,
    line.target?.kind ?? null,
    line.actor?.kind ?? "",
    line.detail ?? null,
  );
  return {
    key: `a${line.seq}`,
    at: line.at,
    who,
    text,
    tone,
    ip: line.ip ?? null,
    userAgent: line.userAgent ?? null,
  };
}

/** One person's logged activity, newest first, including when they signed up. */
export async function personActivity(
  actor: Actor,
  userId: string,
  limit = 100,
): Promise<ActivityLine[]> {
  requireAdminOnly(actor);
  const id = parseObjectId(userId);
  if (!id) throw new DataError("NOT_FOUND");
  await connectDb();
  const [lines, user] = await Promise.all([
    AuditEvent.find({
      kind: { $in: PERSON_KINDS },
      $or: [{ "actor.id": id }, { subjectIds: id }],
    })
      .sort({ seq: -1 })
      .limit(limit)
      .lean(),
    // deleted:ok the admin reads any account's created date
    User.findById(id, { createdAt: 1 }).lean(),
  ]);
  const rows = lines.map((line) => toLine(line as Line, null));
  if (user?.createdAt) {
    rows.push({
      key: "signup",
      at: user.createdAt,
      who: null,
      text: "signed up",
      tone: "ok",
      ip: null,
      userAgent: null,
    });
  }
  return rows.sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** The newest sign ups and sign ins of everyone, for the admin home. */
export async function recentPeopleActivity(
  actor: Actor,
  limit = 25,
): Promise<ActivityLine[]> {
  requireAdminOnly(actor);
  await connectDb();
  const [lines, signups] = await Promise.all([
    AuditEvent.find({
      kind: { $in: PERSON_KINDS },
      "actor.kind": "user",
    })
      .sort({ seq: -1 })
      .limit(limit)
      .lean(),
    // deleted:ok the admin sees every account that signed up, deleted ones included
    User.find(
      { pendingUntil: { $exists: false } },
      { username: 1, createdAt: 1 },
    )
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
  ]);
  const rows: ActivityLine[] = lines.map((line) =>
    toLine(
      line as Line,
      line.actor?.id
        ? {
            id: line.actor.id.toString(),
            name: line.actor.name ?? "unknown",
          }
        : null,
    ),
  );
  for (const user of signups) {
    rows.push({
      key: `s${user._id.toString()}`,
      at: user.createdAt,
      who: { id: user._id.toString(), name: user.username },
      text: "signed up",
      tone: "ok",
      ip: null,
      userAgent: null,
    });
  }
  return rows.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}
