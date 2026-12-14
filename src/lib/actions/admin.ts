"use server";

import { isAPIError } from "better-auth/api";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { requireAdmin } from "@/lib/admin";
import { getAuth } from "@/lib/auth";
import { newPasswordSchema } from "@/lib/passwords";
import { MAX_NAME_LENGTH } from "@/lib/profile";
import { ROLES, type Role } from "@/lib/roles";

const YOURSELF = "Change your own account on your Profile page.";
const EMAIL_TAKEN = "Someone already signs in with this email.";

export type NewAccountInput = { name: string; email: string; password: string; admin: boolean };
export type AccountDetailsInput = { name: string; email: string };

const accountDetailsSchema = z.object({
  name: z.string().trim().min(1, "Enter their name.").max(MAX_NAME_LENGTH, `Use at most ${MAX_NAME_LENGTH} characters.`),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
});

const newAccountSchema = accountDetailsSchema.extend({
  password: newPasswordSchema,
  admin: z.boolean(),
});

function invalidForm(error: z.ZodError) {
  return fail(error.issues[0]?.message ?? "Please check the form.", z.flattenError(error).fieldErrors);
}

/** Better Auth explains the rare failures the forms can't catch, such as an account deleted meanwhile. */
function authFailure(error: unknown) {
  if (!isAPIError(error)) throw error;
  if (error.body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") return fail(EMAIL_TAKEN, { email: [EMAIL_TAKEN] });
  return fail(error.body?.message ?? "That didn't work. Please try again.");
}

/** Signs in an admin and checks the target is someone else, so no admin can lock themselves out. */
async function otherAccount(userId: string): Promise<{ userId: string } | { refused: ActionResult }> {
  const admin = await requireAdmin();
  const parsed = z.uuid().safeParse(userId);
  if (!parsed.success) return { refused: fail("That account doesn't exist.") };
  if (parsed.data === admin.id) return { refused: fail(YOURSELF) };
  return { userId: parsed.data };
}

export async function addAccount(input: NewAccountInput): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = newAccountSchema.safeParse(input);
  if (!parsed.success) return invalidForm(parsed.error);

  const { name, email, password } = parsed.data;
  try {
    await getAuth().api.createUser({
      body: { name, email, password, role: parsed.data.admin ? "admin" : "user", data: { timezone: admin.timezone } },
      headers: await headers(),
    });
  } catch (error) {
    return authFailure(error);
  }
  refresh();
  return ok();
}

/** Their password and GitHub or Google sign-ins keep working; only the email they type changes. */
export async function updateAccountDetails(userId: string, input: AccountDetailsInput): Promise<ActionResult> {
  const target = await otherAccount(userId);
  if ("refused" in target) return target.refused;
  const parsed = accountDetailsSchema.safeParse(input);
  if (!parsed.success) return invalidForm(parsed.error);

  try {
    await getAuth().api.adminUpdateUser({ body: { userId: target.userId, data: parsed.data }, headers: await headers() });
  } catch (error) {
    return authFailure(error);
  }
  refresh();
  return ok();
}

export async function setAccountRole(userId: string, role: Role): Promise<ActionResult> {
  const target = await otherAccount(userId);
  if ("refused" in target) return target.refused;
  const parsed = z.enum(ROLES).safeParse(role);
  if (!parsed.success) return fail("Unknown role.");

  try {
    await getAuth().api.setRole({ body: { userId: target.userId, role: parsed.data }, headers: await headers() });
  } catch (error) {
    return authFailure(error);
  }
  refresh();
  return ok();
}

/** Disabling signs them out everywhere and blocks every way of signing in until it's undone. */
export async function setAccountDisabled(userId: string, disabled: boolean): Promise<ActionResult> {
  const target = await otherAccount(userId);
  if ("refused" in target) return target.refused;

  try {
    const auth = getAuth();
    const requestHeaders = await headers();
    if (disabled) {
      await auth.api.banUser({ body: { userId: target.userId, banReason: "Disabled by an admin" }, headers: requestHeaders });
    } else {
      await auth.api.unbanUser({ body: { userId: target.userId }, headers: requestHeaders });
    }
  } catch (error) {
    return authFailure(error);
  }
  refresh();
  return ok();
}

/** Also gives a password to accounts that so far only sign in with GitHub or Google. */
export async function resetAccountPassword(
  userId: string,
  newPassword: string,
  signOutEverywhere: boolean,
): Promise<ActionResult> {
  const target = await otherAccount(userId);
  if ("refused" in target) return target.refused;
  const parsed = newPasswordSchema.safeParse(newPassword);
  if (!parsed.success) return fail(parsed.error.issues[0].message);

  try {
    const auth = getAuth();
    const requestHeaders = await headers();
    await auth.api.setUserPassword({ body: { userId: target.userId, newPassword: parsed.data }, headers: requestHeaders });
    if (signOutEverywhere) await auth.api.revokeUserSessions({ body: { userId: target.userId }, headers: requestHeaders });
  } catch (error) {
    return authFailure(error);
  }
  refresh();
  return ok();
}

export async function signOutAccount(userId: string): Promise<ActionResult> {
  const target = await otherAccount(userId);
  if ("refused" in target) return target.refused;

  try {
    await getAuth().api.revokeUserSessions({ body: { userId: target.userId }, headers: await headers() });
  } catch (error) {
    return authFailure(error);
  }
  refresh();
  return ok();
}

/** Deletes the account with all of its projects, entries and devices. */
export async function deleteAccount(userId: string): Promise<ActionResult> {
  const target = await otherAccount(userId);
  if ("refused" in target) return target.refused;

  try {
    await getAuth().api.removeUser({ body: { userId: target.userId }, headers: await headers() });
  } catch (error) {
    return authFailure(error);
  }
  refresh();
  return ok();
}

export async function setSignupsOpen(open: boolean): Promise<ActionResult> {
  await requireAdmin();
  const signupEnabled = z.boolean().parse(open);
  await db.insert(appSettings).values({ signupEnabled }).onConflictDoUpdate({ target: appSettings.id, set: { signupEnabled } });
  refresh();
  return ok();
}
