/** Returns `next` only when it is a same-origin path, to prevent open redirects. */
export function safeRedirectPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

const SIGN_IN_FLOW_PATHS = ["/login", "/register", "/welcome"];

/** Where to land after signing in: `next` when it's safe and not part of the sign-in flow itself. */
export function postSignInPath(next: string | null | undefined): string {
  const path = safeRedirectPath(next);
  const pathname = path.split(/[?#]/, 1)[0].replace(/\/+$/, "");
  return SIGN_IN_FLOW_PATHS.includes(pathname) ? "/" : path;
}

/** The welcome screen, which plays after sign-in and then continues to `next`. */
export function welcomePath(next: string | null | undefined): string {
  const path = postSignInPath(next);
  return path === "/" ? "/welcome" : `/welcome?next=${encodeURIComponent(path)}`;
}
