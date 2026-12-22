import { makeSignature } from "better-auth/crypto";
import { handleOAuthUserInfo } from "better-auth/oauth2";
import { vi } from "vitest";
import { getAuth } from "@/lib/auth";
import type { CurrentUser } from "@/lib/session";
import { setTestRequestHeaders, signInAs } from "@/test/session";
import { approveSsoSignIn, type SsoUser } from "@/test/sso";

/** A new Better Auth session for the user, as the cookie a browser would send. */
async function sessionCookie(userId: string) {
  const context = await getAuth().$context;
  const session = await context.internalAdapter.createSession(userId);
  return `${context.authCookies.sessionToken.name}=${session.token}.${await makeSignature(session.token, context.secret)}`;
}

/** Like signInAs(), plus a real Better Auth session cookie for code that passes the request's headers to auth.api. */
export async function signInWithSession(user: CurrentUser) {
  const cookie = await sessionCookie(user.id);
  signInAs(user);
  setTestRequestHeaders(new Headers({ cookie }));
}

/**
 * What Better Auth does once Google confirms who signed in: find the account by its Google ID,
 * else join the account with that email, else create one.
 */
export async function signInWithGoogle(email: string, googleId = `google-${email}`) {
  const context = await getAuth().$context;
  const endpoint = { context, headers: new Headers() } as unknown as Parameters<typeof handleOAuthUserInfo>[0];
  return handleOAuthUserInfo(endpoint, {
    userInfo: { id: googleId, email, emailVerified: true, name: "From Google", image: null },
    account: { providerId: "google", accountId: googleId },
  });
}

/** Where the browser goes after signing in or connecting with a provider, and where when that fails. */
export const DONE_PAGE = "/signed-in";
export const FAILED_PAGE = "/sign-in-failed";

/**
 * Better Auth's real flow: starts signing in, or connecting the provider on the Profile of
 * `connecting`. `approve` plays the provider, turning its authorization URL into the query the
 * browser comes back to Dailo with. Tells where the browser goes next and with which error, or the
 * error that stopped it from starting.
 */
async function continueWith(provider: "github" | "oidc", approve: (authorization: URL) => string, connecting?: { id: string }) {
  const auth = getAuth();
  const cookies = connecting ? [await sessionCookie(connecting.id)] : [];
  const request = (path: string, body?: object) =>
    auth.handler(
      new Request(`${process.env.APP_URL}/api/auth${path}`, {
        method: body ? "POST" : "GET",
        headers: { "content-type": "application/json", origin: process.env.APP_URL!, cookie: cookies.join("; ") },
        body: body && JSON.stringify(body),
      }),
    );

  const start = await request(connecting ? "/link-social" : "/sign-in/social", {
    provider,
    callbackURL: DONE_PAGE,
    errorCallbackURL: FAILED_PAGE,
  });
  if (!start.ok) return { to: null, error: ((await start.json()) as { code?: string }).code ?? null };
  cookies.push(...start.headers.getSetCookie().map((cookie) => cookie.split(";")[0]));
  const authorization = new URL(((await start.json()) as { url: string }).url);

  const callback = await request(`/callback/${provider}?${approve(authorization)}`);
  const next = new URL(callback.headers.get("location") ?? "/", process.env.APP_URL);
  return { to: next.pathname, error: next.searchParams.get("error") };
}

/** Continues with GitHub, which answers as `githubUser`. */
export async function continueWithGitHub(githubUser: { id: string; email: string }, connecting?: { id: string }) {
  const github = (await getAuth().$context).socialProviders.find(({ id }) => id === "github");
  if (!github) throw new Error("GitHub isn't set up: GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET are missing.");
  vi.spyOn(github, "validateAuthorizationCode").mockResolvedValue({ accessToken: "from-github", tokenType: "bearer" });
  vi.spyOn(github, "getUserInfo").mockResolvedValue({
    user: { email: githubUser.email, emailVerified: true, name: "From GitHub" },
    data: { id: githubUser.id },
  });
  const approve = (authorization: URL) => `code=from-github&state=${authorization.searchParams.get("state")}`;
  return continueWith("github", approve, connecting);
}

/** Continues with the SSO provider, where `user` logs in. Needs fakeSsoProvider() in the test file. */
export async function continueWithSso(user: SsoUser, connecting?: { id: string }) {
  return continueWith("oidc", (authorization) => approveSsoSignIn(authorization, user), connecting);
}
