import "server-only";
import { asc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { isSocialProvider, type SocialProvider } from "@/lib/auth-providers";

export type SignInMethods = { hasPassword: boolean; providers: SocialProvider[] };

export async function getSignInMethods(userId: string): Promise<SignInMethods> {
  const rows = await db
    .select({ providerId: accounts.providerId, hasPassword: isNotNull(accounts.password) })
    .from(accounts)
    .where(eq(accounts.userId, userId))
    .orderBy(asc(accounts.createdAt));

  return {
    hasPassword: rows.some((row) => row.providerId === "credential" && row.hasPassword),
    providers: [...new Set(rows.map((row) => row.providerId).filter(isSocialProvider))],
  };
}
