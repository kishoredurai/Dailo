import "server-only";
import { db } from "@/db";
import { appSettings } from "@/db/schema";

/** Whether a first Google or SSO sign-in creates an account. The admin can add people either way. */
export async function signupsOpen(): Promise<boolean> {
  const [settings] = await db.select({ open: appSettings.signupEnabled }).from(appSettings);
  return settings?.open ?? true;
}
