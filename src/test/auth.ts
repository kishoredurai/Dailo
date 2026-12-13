import { and, eq } from "drizzle-orm";
import { makeSignature } from "better-auth/crypto";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { getAuth } from "@/lib/auth";
import type { CurrentUser } from "@/lib/session";
import { setTestRequestHeaders, signInAs } from "@/test/session";

/** Like signInAs(), plus a real Better Auth session cookie for code that passes the request's headers to auth.api. */
export async function signInWithSession(user: CurrentUser) {
  const context = await getAuth().$context;
  const session = await context.internalAdapter.createSession(user.id);
  const signed = `${session.token}.${await makeSignature(session.token, context.secret)}`;
  signInAs(user);
  setTestRequestHeaders(new Headers({ cookie: `${context.authCookies.sessionToken.name}=${signed}` }));
}

/** Gives the user an email-and-password login, the way signing up does. */
export async function addPasswordLogin(userId: string, password: string) {
  const context = await getAuth().$context;
  await db
    .insert(accounts)
    .values({ userId, providerId: "credential", accountId: userId, password: await context.password.hash(password) });
}

export async function passwordMatches(userId: string, password: string) {
  const [account] = await db
    .select({ hash: accounts.password })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")));
  if (!account?.hash) return false;
  const context = await getAuth().$context;
  return context.password.verify({ hash: account.hash, password });
}
