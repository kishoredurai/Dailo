import "server-only";
import { db } from "@/db";
import { appSettings, users } from "@/db/schema";

export async function hasNoAccounts(): Promise<boolean> {
  const [anyone] = await db.select({ id: users.id }).from(users).limit(1);
  return !anyone;
}

/** Whether people can create their own accounts. The first account can always be created. */
export async function signupsOpen(): Promise<boolean> {
  const [settings] = await db.select({ open: appSettings.signupEnabled }).from(appSettings);
  return (settings?.open ?? true) || (await hasNoAccounts());
}
