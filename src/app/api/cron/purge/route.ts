import { checkCronAuth } from "@/lib/cron-auth";
import { runPurge } from "@/lib/data/purge";

// Spec 0026 AC-1, AC-3, AC-15. The daily purge, called by Vercel Cron with `Authorization: Bearer <CRON_SECRET>`. No
// session and no cookie: the secret is the only way in, and with no secret set nothing runs. The answer holds counts
// only, never an id or any content, and is never cached. (The route is dynamic because it reads the request headers;
// `dynamic = "force-dynamic"` is not allowed with Cache Components.)
export const maxDuration = 60;

const HEADERS = { "Cache-Control": "no-store" };
const reply = (body: Record<string, unknown>, status: number) =>
  Response.json(body, { status, headers: HEADERS });

export async function GET(request: Request): Promise<Response> {
  const auth = checkCronAuth(
    request.headers.get("authorization"),
    process.env.CRON_SECRET,
  );
  if (auth === "no_secret") return reply({ ok: false }, 503);
  if (auth === "denied") return reply({ ok: false }, 401);

  try {
    const result = await runPurge();
    if (result.status === "already_running")
      return reply({ ok: false, status: "running" }, 409);
    return reply(
      {
        ok: result.status === "ok",
        mode: result.mode,
        status: result.status,
        counts: result.counts,
      },
      200,
    );
  } catch (error) {
    // The database could not be reached, or the run could not start. Type only, never a message.
    console.error(
      "purge route failed",
      error instanceof Error ? error.name : "Error",
    );
    return reply({ ok: false }, 500);
  }
}
