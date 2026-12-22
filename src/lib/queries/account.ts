import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { isSocialProvider, type SocialProvider } from "@/lib/auth-providers";

export type SignInMethods = { providers: SocialProvider[] };

function toSignInMethods(providerIds: string[]): SignInMethods {
  return { providers: [...new Set(providerIds.filter(isSocialProvider))] };
}

export async function getSignInMethods(userId: string): Promise<SignInMethods> {
  const logins = await db
    .select({ providerId: accounts.providerId })
    .from(accounts)
    .where(eq(accounts.userId, userId))
    .orderBy(asc(accounts.createdAt));
  return toSignInMethods(logins.map((login) => login.providerId));
}

export type LinkedAccount = { id: string; provider: SocialProvider; linkedAt: string };

/** The user's Google, SSO and GitHub logins, oldest first. */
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
    .select({ userId: accounts.userId, providerId: accounts.providerId })
    .from(accounts)
    .orderBy(asc(accounts.createdAt));
  return new Map(
    [...Map.groupBy(logins, (login) => login.userId)].map(([userId, rows]) => [
      userId,
      toSignInMethods(rows.map((row) => row.providerId)),
    ]),
  );
}
