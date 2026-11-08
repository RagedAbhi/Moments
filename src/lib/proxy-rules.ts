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
export function bouncesSignedIn(pathname: string, searchParams: URLSearchParams): boolean {
  if (!isUnder(pathname, GUEST_ONLY)) return false;
  if (searchParams.has("expired")) return false;
  if (isUnder(pathname, ["/sign-up"]) && (searchParams.get("invite") ?? "") !== "") return false;
  return true;
}
