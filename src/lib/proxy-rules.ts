// The one routing rule the proxy applies to a signed in person, kept apart so it can be tested.

const GUEST_ONLY = ["/sign-in", "/sign-up"];

const isUnder = (path: string, prefixes: string[]) =>
  prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

/**
 * Should a signed in person be sent to the Hearth from this address?
 * Sign in and sign up are for guests, with two exceptions:
 * - `expired`: a stale cookie sent here by `verifySession` must reach the form to be replaced.
 * - `/sign-up` with a non empty `invite`: the page tells a signed in person what the link means
 *   instead (spec 0005 AC-8). Nothing else on these pages changes.
 */
export function bouncesSignedIn(
  pathname: string,
  searchParams: URLSearchParams,
): boolean {
  if (!isUnder(pathname, GUEST_ONLY)) return false;
  if (searchParams.has("expired")) return false;
  if (
    isUnder(pathname, ["/sign-up"]) &&
    (searchParams.get("invite") ?? "") !== ""
  )
    return false;
  return true;
}

/**
 * Spec 0006: these requests check the session themselves and answer a signed out person with data
 * (`signed_out`, or 401 JSON). A redirect to the sign in page would send the form or the upload
 * request an HTML page instead, so the proxy lets them through.
 * - anything under `/api/uploads/` or `/api/people/` (Circle search, spec 0016)
 * - `/api/cron/` (spec 0026): called by Vercel Cron with a bearer secret, never with a cookie
 * - a Server Action POST to `/new` (Server Actions carry a `next-action` header)
 */
export function handlesOwnSession(
  pathname: string,
  method: string,
  isServerAction: boolean,
): boolean {
  if (isUnder(pathname, ["/api/uploads", "/api/people", "/api/cron"]))
    return true;
  if (method === "POST" && isServerAction) {
    return pathname === "/new" || /^\/moments\/[^/]+\/edit$/.test(pathname);
  }
  return false;
}

/**
 * Spec 0018 AC-7: a signed out visit to exactly `/` (no query) opens the welcome page.
 * Every other signed out address still goes to the sign in page with `next`.
 */
export function sendsToWelcome(pathname: string, search: string): boolean {
  return pathname === "/" && search === "";
}

/** A signed in person never sees the welcome page (spec 0018 AC-7). */
export function isWelcomePath(pathname: string): boolean {
  return pathname === "/welcome" || pathname.startsWith("/welcome/");
}

/** Spec 0022 AC-1. Everything at `/admin` or under it is the admin area; the normal session rules never apply to it. */
export function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}
