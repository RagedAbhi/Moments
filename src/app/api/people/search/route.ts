import { isDataError } from "@/lib/data/errors";
import { searchPeople } from "@/lib/data/friends";
import { THROTTLE } from "@/lib/data/rules";
import { consumeRate, searchKey } from "@/lib/data/throttle";
import { getCurrentUser } from "@/lib/session";

// Spec 0016 AC-8, AC-9: Circle search as you type. A read, so a GET the browser can cancel when you type again.
// A signed out person gets 401 JSON, never a redirect. Every call counts toward the limit, even a short query.
// The query is never logged.

const reply = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  const viewer = await getCurrentUser();
  if (!viewer) return reply(401, { error: "signed_out" });

  const q = new URL(request.url).searchParams.get("q") ?? "";
  if (q.length > 100) return reply(200, { people: [] });

  try {
    await consumeRate(searchKey(viewer.id), THROTTLE.searchesMax);
  } catch (error) {
    if (isDataError(error, "THROTTLED")) return reply(429, { throttled: true });
    throw error;
  }
  return reply(200, { people: await searchPeople(viewer.id, q) });
}
