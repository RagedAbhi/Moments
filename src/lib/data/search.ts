import "server-only";
import { connectDb } from "@/lib/db";
import { toFeedPosts } from "@/lib/hearth";
import { momentLabel } from "@/lib/moment-label";
import { Echo } from "@/models/echo";
import { Moment } from "@/models/moment";
import { User } from "@/models/user";
import { DataError } from "./errors";
import { describePosts } from "./feed";
import { personFrom, searchPeople, type PersonResult } from "./friends";
import { parseObjectId } from "./ids";
import { hydrate } from "./moments";

// Design test (album look): one search across your own Moments. Only Moments where you are a Companion are read, so
// a result can never show something you could not open. At family scale (hundreds of Moments each) the words are
// matched here, in memory, after one indexed read on `companionIds`; no search index.

export type SearchMoment = {
  id: string;
  title: string;
  place?: string;
  eventDate: string;
  cover: string | null;
  /** Set when the Moment matched only through an Echo: who wrote it and the words. */
  echo?: { author: string; text: string };
};
export type SearchPlace = { name: string; count: number };
export type SearchResult = {
  moments: SearchMoment[];
  places: SearchPlace[];
  people: PersonResult[];
};

const SCAN_MAX = 2000;
const MOMENTS_MAX = 6;
const PLACES_MAX = 4;

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True when every word starts a word somewhere in the text ("nap" finds "Napasar", "wed" finds "first wedding"). */
function matchesAll(text: string, words: RegExp[]): boolean {
  return words.every((word) => word.test(text));
}

/** The event date as words a person might type: "2026", "november", "nov". */
function dateWords(eventDate: string): string {
  const [year, month] = eventDate.split("-");
  if (!month) return year;
  const name = MONTHS[Number(month) - 1] ?? "";
  return `${year} ${name} ${name.slice(0, 3)}`;
}

export async function searchAll(
  viewerId: string,
  query: string,
): Promise<SearchResult> {
  const viewer = parseObjectId(viewerId);
  if (!viewer) throw new DataError("NOT_FOUND");
  const text = query.trim().toLowerCase();
  if (text.length < 2) return { moments: [], places: [], people: [] };

  const words = text
    .split(/\s+/)
    .slice(0, 6)
    .map((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(w)}`, "iu"));

  await connectDb();
  const rows = await Moment.find({ companionIds: viewer })
    .sort({ eventSortKey: -1, _id: -1 })
    .limit(SCAN_MAX)
    .select({ title: 1, story: 1, place: 1, eventDate: 1 })
    .lean();

  // Moments that match on their own words, the place or the date.
  const direct = new Set<string>();
  for (const row of rows) {
    const hay = `${row.title ?? ""} ${row.story ?? ""} ${row.place ?? ""} ${dateWords(row.eventDate)}`;
    if (matchesAll(hay, words)) direct.add(String(row._id));
  }

  // Moments that match through an Echo someone added.
  const echoHit = new Map<string, { authorId: string; text: string }>();
  const ids = rows.map((r) => r._id);
  if (ids.length > 0) {
    const echoes = await Echo.find({ momentId: { $in: ids } })
      .select({ momentId: 1, authorId: 1, text: 1 })
      .lean();
    for (const echo of echoes) {
      const id = String(echo.momentId);
      if (direct.has(id) || echoHit.has(id)) continue;
      if (matchesAll(echo.text, words))
        echoHit.set(id, { authorId: String(echo.authorId), text: echo.text });
    }
  }

  const picked = rows
    .filter((r) => direct.has(String(r._id)) || echoHit.has(String(r._id)))
    .slice(0, MOMENTS_MAX);

  const full = picked.length
    ? await Moment.find({ _id: { $in: picked.map((r) => r._id) } }).lean()
    : [];
  const order = new Map(picked.map((r, i) => [String(r._id), i]));
  full.sort(
    (a, b) => (order.get(String(a._id)) ?? 0) - (order.get(String(b._id)) ?? 0),
  );
  const posts = full.length
    ? await toFeedPosts(
        viewerId,
        await describePosts(viewerId, await hydrate(full)),
      )
    : [];

  const authorIds = [...new Set([...echoHit.values()].map((e) => e.authorId))];
  const authors = authorIds.length
    ? // deleted:ok names only: an Echo by a deleted account is shown as Former member (spec 0021 AC-9).
      await User.find({ _id: { $in: authorIds } })
        .select({ displayName: 1, deletedAt: 1 })
        .lean()
    : [];
  const authorById = new Map(authors.map((u) => [String(u._id), u]));

  const moments: SearchMoment[] = posts.map((post) => {
    const hit = echoHit.get(post.id);
    return {
      id: post.id,
      title: momentLabel(post.title, post.eventDate),
      place: post.place,
      eventDate: post.eventDate,
      cover: post.photos[0]?.url ?? null,
      echo: hit
        ? {
            author:
              hit.authorId === viewerId
                ? "You"
                : personFrom(hit.authorId, authorById.get(hit.authorId))
                    .displayName,
            text: hit.text,
          }
        : undefined,
    };
  });

  // Places whose name matches, with how many of your Moments are there.
  const counts = new Map<string, SearchPlace>();
  for (const row of rows) {
    const place = row.place?.trim();
    if (!place || !matchesAll(place, words)) continue;
    const key = place.toLowerCase();
    const entry = counts.get(key);
    if (entry) entry.count += 1;
    else counts.set(key, { name: place, count: 1 });
  }
  const places = [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, PLACES_MAX);

  const people = await searchPeople(viewerId, text.replace(/^@/, ""));

  return { moments, places, people };
}
