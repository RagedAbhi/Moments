import "server-only";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { Echo } from "@/models/echo";
import { User } from "@/models/user";
import { acceptedFriendsAmong, personFrom } from "./friends";
import { parseObjectId } from "./ids";
import type { MomentView } from "./moments";
import { LIMITS } from "./rules";

/** What a viewer is to a Moment (spec 0010). Decides which controls a post shows. */
export type PostRelation = "friend" | "former_friend" | "reader";

export type EchoPreview = {
  id: string;
  author: { id: string; displayName: string; former?: boolean };
  text: string;
  /** ISO string, so it can cross to the browser. */
  createdAt: string;
};

export type FeedPostData = {
  moment: MomentView;
  relation: PostRelation;
  echoCount: number;
  echoFull: boolean;
  /** The newest two Echoes, older first. */
  latestEchoes: EchoPreview[];
};

async function latestFor(momentId: Types.ObjectId): Promise<EchoPreview[]> {
  const rows = await Echo.find(
    { momentId },
    { authorId: 1, text: 1, createdAt: 1 },
  )
    .sort({ createdAt: -1, _id: -1 })
    .limit(LIMITS.feedEchoPreview)
    .lean();
  return rows.reverse().map((r) => ({
    id: r._id.toString(),
    author: { id: r.authorId.toString(), displayName: "" },
    text: r.text,
    createdAt: r.createdAt.toISOString(),
  }));
}

async function nameAuthors(previews: EchoPreview[][]): Promise<void> {
  const ids = [...new Set(previews.flat().map((p) => p.author.id))];
  if (ids.length === 0) return;
  // deleted:ok names only: an Echo by a deleted account is shown as Former member (spec 0021 AC-9).
  const users = await User.find(
    { _id: { $in: ids.map((i) => new Types.ObjectId(i)) } },
    { displayName: 1, deletedAt: 1 },
  ).lean();
  const byId = new Map(users.map((u) => [u._id.toString(), u]));
  for (const p of previews.flat())
    p.author = personFrom(p.author.id, byId.get(p.author.id));
}

/**
 * Spec 0010. For one page of Moments the viewer may already read: their relation to each, the Echo count and
 * the latest two Echoes. One friend lookup, one grouped count and one small read per Moment with Echoes.
 */
export async function describePosts(
  viewerId: string,
  moments: MomentView[],
): Promise<FeedPostData[]> {
  const viewer = parseObjectId(viewerId);
  if (!viewer || moments.length === 0) return [];
  await connectDb();

  const ids = moments.map((m) => new Types.ObjectId(m.id));
  const authorIds = [
    ...new Set(
      moments.filter((m) => m.authorId !== viewerId).map((m) => m.authorId),
    ),
  ].map((a) => new Types.ObjectId(a));

  const [friends, counts] = await Promise.all([
    acceptedFriendsAmong(viewer, authorIds),
    Echo.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { momentId: { $in: ids } } },
      { $group: { _id: "$momentId", n: { $sum: 1 } } },
    ]),
  ]);
  const countOf = new Map(counts.map((c) => [c._id.toString(), c.n]));

  const latest = await Promise.all(
    moments.map((m, i) =>
      (countOf.get(m.id) ?? 0) > 0 ? latestFor(ids[i]) : Promise.resolve([]),
    ),
  );
  await nameAuthors(latest);

  return moments.map((moment, i) => {
    const companion = moment.companions.some((c) => c.id === viewerId);
    const relation: PostRelation = !companion
      ? "reader"
      : moment.authorId === viewerId || friends.has(moment.authorId)
        ? "friend"
        : "former_friend";
    const echoCount = countOf.get(moment.id) ?? 0;
    return {
      moment,
      relation,
      echoCount,
      echoFull: echoCount >= LIMITS.echoesPerMomentMax,
      latestEchoes: latest[i],
    };
  });
}

/** The count and latest two Echoes of one Moment, returned after a share so the post can update. */
export async function latestEchoPreview(
  momentId: string,
): Promise<{ echoCount: number; latestEchoes: EchoPreview[] }> {
  const id = parseObjectId(momentId);
  if (!id) return { echoCount: 0, latestEchoes: [] };
  await connectDb();
  const [echoCount, latestEchoes] = await Promise.all([
    Echo.countDocuments({ momentId: id }),
    latestFor(id),
  ]);
  await nameAuthors([latestEchoes]);
  return { echoCount, latestEchoes };
}
