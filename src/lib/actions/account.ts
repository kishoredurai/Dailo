"use server";

import { isAPIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { getAuth } from "@/lib/auth";
import { isPrimaryProvider, isSocialProvider, joinWith, providerLabels, type SocialProvider } from "@/lib/auth-providers";
import { requireUser } from "@/lib/session";
import { getSignInProviders } from "@/lib/sign-in-providers";

/**
 * Disconnects a login, as long as another one that works right now is left. A Google or SSO login
 * also needs another of those left: they're what accounts sign in with, and GitHub is only an extra.
 */
export async function disconnectAccount(accountId: string): Promise<ActionResult> {
  const user = await requireUser();
  const [logins, available] = await Promise.all([
    db.select({ id: accounts.id, providerId: accounts.providerId }).from(accounts).where(eq(accounts.userId, user.id)),
    getSignInProviders(),
  ]);
  const target = logins.find((login) => login.id === accountId);
  if (!target || !isSocialProvider(target.providerId)) return fail("That account isn't connected anymore.");
  const labels = providerLabels();
  const label = labels[target.providerId];
  const leftOver = (counts: (provider: SocialProvider) => boolean) =>
    logins.some(
      ({ id, providerId }) =>
        id !== target.id && isSocialProvider(providerId) && available.includes(providerId) && counts(providerId),
    );
  if (!leftOver(() => true)) return fail(`${label} is how you sign in, so it can't be disconnected.`);
  if (isPrimaryProvider(target.providerId) && !leftOver(isPrimaryProvider)) {
    return fail(`Everyone signs in to Dailo with ${joinWith(available, labels)}, so your last ${label} account stays connected.`);
  }

  try {
    await getAuth().api.unlinkAccount({ body: { accountId: target.id }, headers: await headers() });
  } catch (error) {
    if (!isAPIError(error)) throw error;
    return fail(
      error.body?.code === "SESSION_NOT_FRESH"
        ? `For your security, sign out and back in, then disconnect ${label}.`
        : (error.body?.message ?? `Couldn't disconnect ${label}. Please try again.`),
    );
  }
  refresh();
  return ok();
}
