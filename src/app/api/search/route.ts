import { isDataError } from "@/lib/data/errors";
import { THROTTLE } from "@/lib/data/rules";
import { searchAll } from "@/lib/data/search";
import { consumeRate, searchKey } from "@/lib/data/throttle";
import { getCurrentUser } from "@/lib/session";

// Design test (album look): the search screen as you type. Same shape as /api/people/search: a GET the browser can
// cancel, 401 JSON when signed out, and the same per person limit. The query is never logged.

const reply = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  const viewer = await getCurrentUser();
  if (!viewer) return reply(401, { error: "signed_out" });

  const q = new URL(request.url).searchParams.get("q") ?? "";
  if (q.length > 100)
    return reply(200, { moments: [], places: [], people: [] });

  try {
    await consumeRate(searchKey(viewer.id), THROTTLE.searchesMax);
  } catch (error) {
    if (isDataError(error, "THROTTLED")) return reply(429, { throttled: true });
    throw error;
  }
  return reply(200, await searchAll(viewer.id, q));
}
