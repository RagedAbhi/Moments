import { getIronSession, nextProxyCookies } from "iron-session";
import { NextResponse, type NextRequest } from "next/server";
import { RENEW_AFTER_MS, isFreshSession, sessionOptions, type SessionData } from "@/lib/session-config";

// An optimistic check only: a cookie exists and unseals. The real check (the version against
// the database) is `verifySession`, which every protected page and action calls (spec 0003).

const PUBLIC_PREFIXES = ["/sign-in", "/sign-up", "/forgot-password", "/reset", "/verify-email"];
const GUEST_ONLY = ["/sign-in", "/sign-up"];

const isUnder = (path: string, prefixes: string[]) =>
  prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

export async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  const response = NextResponse.next();
  const session = await getIronSession<SessionData>(nextProxyCookies(request, response), sessionOptions());
  const signedIn = isFreshSession(session);

  if (signedIn) {
    // A stale cookie sent here by `verifySession` must be allowed to reach the form to be replaced.
    if (isUnder(pathname, GUEST_ONLY) && !searchParams.has("expired")) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    if (Date.now() - session.iat > RENEW_AFTER_MS) {
      session.iat = Date.now();
      await session.save();
    }
    return response;
  }

  if (isUnder(pathname, PUBLIC_PREFIXES)) return response;

  const target = new URL("/sign-in", request.url);
  target.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(target);
}

export const config = {
  // Leaves alone: Next internals, the manifest, icons, and any file with a public asset extension.
  matcher: [
    "/((?!_next/|manifest\\.webmanifest|manifest\\.json|favicon\\.ico|icon|apple-icon|robots\\.txt|sitemap\\.xml|.*\\.(?:png|jpg|jpeg|svg|ico|webp|webmanifest|json|txt|js|css|woff2?)$).*)",
  ],
};
