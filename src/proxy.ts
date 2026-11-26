import { getIronSession, nextProxyCookies } from "iron-session";
import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_MARKER_HEADER,
  ADMIN_RESPONSE_HEADERS,
  adminMarker,
} from "@/lib/admin-gate";
import {
  bouncesSignedIn,
  handlesOwnSession,
  isAdminPath,
  isWelcomePath,
  sendsToWelcome,
} from "@/lib/proxy-rules";
import {
  RENEW_AFTER_MS,
  isFreshSession,
  sessionOptions,
  type SessionData,
} from "@/lib/session-config";

// An optimistic check only: a cookie exists and unseals. The real check (the version against
// the database) is `verifySession`, which every protected page and action calls (spec 0003).

const PUBLIC_PREFIXES = [
  "/welcome",
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset",
  "/verify-email",
  "/restore-account",
];

const isUnder = (path: string, prefixes: string[]) =>
  prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

export async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;

  // Spec 0022. Everything under /admin skips the normal session rules (no redirect, no renewal) and gets the admin
  // headers. Anyone may send the gate header, so it is dropped from every request first; only the proxy sets it.
  const forwarded = new Headers(request.headers);
  const hadMarker = forwarded.has(ADMIN_MARKER_HEADER);
  forwarded.delete(ADMIN_MARKER_HEADER);
  if (isAdminPath(pathname)) {
    forwarded.set(ADMIN_MARKER_HEADER, adminMarker());
    const adminResponse = NextResponse.next({
      request: { headers: forwarded },
    });
    for (const [key, value] of Object.entries(ADMIN_RESPONSE_HEADERS))
      adminResponse.headers.set(key, value);
    return adminResponse;
  }
  const response = NextResponse.next(
    hadMarker ? { request: { headers: forwarded } } : undefined,
  );
  const session = await getIronSession<SessionData>(
    nextProxyCookies(request, response),
    sessionOptions(),
  );
  const signedIn = isFreshSession(session);

  if (signedIn) {
    // Sign in and sign up are for guests. The exceptions (a stale cookie, an invite link) are in proxy-rules.
    if (isWelcomePath(pathname) || bouncesSignedIn(pathname, searchParams)) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    if (Date.now() - session.iat > RENEW_AFTER_MS) {
      session.iat = Date.now();
      await session.save();
    }
    return response;
  }

  if (sendsToWelcome(pathname, search))
    return NextResponse.redirect(new URL("/welcome", request.url));
  if (isUnder(pathname, PUBLIC_PREFIXES)) return response;
  if (
    handlesOwnSession(
      pathname,
      request.method,
      request.headers.has("next-action"),
    )
  )
    return response;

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
