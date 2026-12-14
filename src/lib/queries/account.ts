import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { isSocialProvider, type SocialProvider } from "@/lib/auth-providers";

export type SignInMethods = { hasPassword: boolean; providers: SocialProvider[] };

type Login = { providerId: string; hasPassword: boolean };

const loginFields = { providerId: accounts.providerId, hasPassword: sql<boolean>`${accounts.password} is not null` };

function toSignInMethods(logins: Login[]): SignInMethods {
  return {
    hasPassword: logins.some((login) => login.providerId === "credential" && login.hasPassword),
    providers: [...new Set(logins.map((login) => login.providerId).filter(isSocialProvider))],
  };
}

export async function getSignInMethods(userId: string): Promise<SignInMethods> {
  const logins = await db.select(loginFields).from(accounts).where(eq(accounts.userId, userId)).orderBy(asc(accounts.createdAt));
  return toSignInMethods(logins);
}

export type LinkedAccount = { id: string; provider: SocialProvider; linkedAt: string };

/** The user's GitHub and Google logins, oldest first. */
export async function getLinkedAccounts(userId: string): Promise<LinkedAccount[]> {
  const rows = await db
    .select({ id: accounts.id, providerId: accounts.providerId, createdAt: accounts.createdAt })
    .from(accounts)
    .where(eq(accounts.userId, userId))
    .orderBy(asc(accounts.createdAt));
  return rows.flatMap(({ id, providerId, createdAt }) =>
    isSocialProvider(providerId) ? [{ id, provider: providerId, linkedAt: createdAt.toISOString() }] : [],
  );
}

/** Sign-in methods for every account, by user id. Accounts without any are missing. */
export async function listSignInMethods(): Promise<Map<string, SignInMethods>> {
  const logins = await db
    .select({ userId: accounts.userId, ...loginFields })
    .from(accounts)
    .orderBy(asc(accounts.createdAt));
  return new Map(
    [...Map.groupBy(logins, (login) => login.userId)].map(([userId, rows]) => [userId, toSignInMethods(rows)]),
  );
}
