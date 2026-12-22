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
import { getConfiguredSocialProviders } from "@/lib/auth-providers";
import { MAX_NAME_LENGTH } from "@/lib/profile";

const YOURSELF = "Change your own account on your Profile page.";
const EMAIL_TAKEN = "Someone already signs in with this email.";

export type AccountDetailsInput = { name: string; email: string };

const accountDetailsSchema = z.object({
  name: z.string().trim().min(1, "Enter their name.").max(MAX_NAME_LENGTH, `Use at most ${MAX_NAME_LENGTH} characters.`),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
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

/** Signs in the admin and checks the target is someone else, so the admin can't lock themselves out. */
async function otherAccount(userId: string): Promise<{ userId: string } | { refused: ActionResult }> {
  const admin = await requireAdmin();
  const parsed = z.uuid().safeParse(userId);
  if (!parsed.success) return { refused: fail("That account doesn't exist.") };
  if (parsed.data === admin.id) return { refused: fail(YOURSELF) };
  return { userId: parsed.data };
}

/**
 * Lets someone in even while sign-ups are closed: their first Google or SSO sign-in with this email
 * joins the account. The email counts as verified, because Better Auth only joins those.
 */
export async function addAccount(input: AccountDetailsInput): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = accountDetailsSchema.safeParse(input);
  if (!parsed.success) return invalidForm(parsed.error);

  try {
    await getAuth().api.createUser({
      body: { ...parsed.data, data: { timezone: admin.timezone, emailVerified: true } },
      headers: await headers(),
    });
  } catch (error) {
    return authFailure(error);
  }
  refresh();
  return ok();
}

/** Providers find the account by their own ID rather than the email, so their sign-in keeps working. */
export async function updateAccountDetails(userId: string, input: AccountDetailsInput): Promise<ActionResult> {
  const target = await otherAccount(userId);
  if ("refused" in target) return target.refused;
  const parsed = accountDetailsSchema.safeParse(input);
  if (!parsed.success) return invalidForm(parsed.error);

  try {
    await getAuth().api.adminUpdateUser({
      body: { userId: target.userId, data: { ...parsed.data, emailVerified: true } },
      headers: await headers(),
    });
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

/** Lets people join and sign in with the SSO provider, like with Google. */
export async function setOidcSignIn(on: boolean): Promise<ActionResult> {
  await requireAdmin();
  const oidcSignInEnabled = z.boolean().parse(on);
  if (oidcSignInEnabled && !getConfiguredSocialProviders().includes("oidc")) {
    return fail("Set OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET on the server first.");
  }
  await db
    .insert(appSettings)
    .values({ oidcSignInEnabled })
    .onConflictDoUpdate({ target: appSettings.id, set: { oidcSignInEnabled } });
  refresh();
  return ok();
}

/** Lets people sign in with GitHub once they've connected it on their Profile. Accounts still start elsewhere. */
export async function setGitHubSignIn(on: boolean): Promise<ActionResult> {
  await requireAdmin();
  const githubSignInEnabled = z.boolean().parse(on);
  if (githubSignInEnabled && !getConfiguredSocialProviders().includes("github")) {
    return fail("Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET on the server first.");
  }
  await db
    .insert(appSettings)
    .values({ githubSignInEnabled })
    .onConflictDoUpdate({ target: appSettings.id, set: { githubSignInEnabled } });
  refresh();
  return ok();
}
