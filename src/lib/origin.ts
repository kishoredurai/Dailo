import "server-only";

/**
 * CSRF check for cookie-authenticated POST route handlers, like Next.js does for Server
 * Actions: a browser's Origin must match the host the request was sent to.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
