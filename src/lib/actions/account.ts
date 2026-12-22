"use server";

import { isAPIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { getAuth } from "@/lib/auth";
import { isSocialProvider, SOCIAL_PROVIDER_LABELS } from "@/lib/auth-providers";
import { requireUser } from "@/lib/session";

/**
 * Disconnects a Google or GitHub login, as long as another way to sign in is left. The last Google
 * login stays too: everyone signs in with Google, and GitHub is only an extra.
 */
export async function disconnectAccount(accountId: string): Promise<ActionResult> {
  const user = await requireUser();
  const logins = await db
    .select({ id: accounts.id, providerId: accounts.providerId })
    .from(accounts)
    .where(eq(accounts.userId, user.id));
  const target = logins.find((login) => login.id === accountId);
  if (!target || !isSocialProvider(target.providerId)) return fail("That account isn't connected anymore.");
  const label = SOCIAL_PROVIDER_LABELS[target.providerId];
  const others = logins.filter((login) => login.id !== target.id && isSocialProvider(login.providerId));
  if (others.length === 0) return fail(`${label} is how you sign in, so it can't be disconnected.`);
  if (target.providerId === "google" && !others.some((login) => login.providerId === "google")) {
    return fail("Everyone signs in to Dailo with Google, so your last Google account stays connected.");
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
