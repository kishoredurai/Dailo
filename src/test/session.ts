import type { CurrentUser } from "@/lib/session";

let signedIn: CurrentUser | null = null;

/** Who `requireUser()` returns in integration tests. */
export function signInAs(user: CurrentUser | null) {
  signedIn = user;
}

export function currentTestUser(): CurrentUser {
  if (!signedIn) throw new Error("No test user is signed in. Call signInAs() first.");
  return signedIn;
}

/** What `getSession()` returns in integration tests: the part of Better Auth's session the app reads. */
export function testSession(): { user: CurrentUser } | null {
  return signedIn ? { user: signedIn } : null;
}
