"use server";

import { isAPIError } from "better-auth/api";
import { eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { getAuth } from "@/lib/auth";
import { isSocialProvider, SOCIAL_PROVIDER_LABELS } from "@/lib/auth-providers";
import { newPasswordSchema } from "@/lib/passwords";
import { requireUser } from "@/lib/session";

/**
 * Adds a password to an account that so far signs in only with GitHub or Google.
 * Changing an existing password goes through the auth client instead, where
 * Better Auth rate-limits guesses at the current one.
 */
export async function setPassword(newPassword: string): Promise<ActionResult> {
  await requireUser();
  const parsed = newPasswordSchema.safeParse(newPassword);
  if (!parsed.success) return fail(parsed.error.issues[0].message);

  try {
    await getAuth().api.setPassword({ body: { newPassword: parsed.data }, headers: await headers() });
  } catch (error) {
    if (!isAPIError(error)) throw error;
    refresh();
    return fail(
      error.body?.code === "PASSWORD_ALREADY_SET"
        ? "Your account already has a password. Change it instead."
        : (error.body?.message ?? "Couldn't set your password. Please try again."),
    );
  }
  refresh();
  return ok();
}

/** Disconnects a GitHub or Google login, as long as another way to sign in is left. */
export async function disconnectAccount(accountId: string): Promise<ActionResult> {
  const user = await requireUser();
  const logins = await db
    .select({ id: accounts.id, providerId: accounts.providerId, hasPassword: sql<boolean>`${accounts.password} is not null` })
    .from(accounts)
    .where(eq(accounts.userId, user.id));
  const target = logins.find((login) => login.id === accountId);
  if (!target || !isSocialProvider(target.providerId)) return fail("That account isn't connected anymore.");
  const label = SOCIAL_PROVIDER_LABELS[target.providerId];
  const othersLeft = logins.some((login) => login.id !== target.id && (login.providerId !== "credential" || login.hasPassword));
  if (!othersLeft) return fail(`${label} is your only way to sign in. Set a password first.`);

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
