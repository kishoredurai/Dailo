"use server";

import { isAPIError } from "better-auth/api";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { getAuth } from "@/lib/auth";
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
