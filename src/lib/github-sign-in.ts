import "server-only";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { getConfiguredSocialProviders, type SocialProvider } from "@/lib/auth-providers";

/** Whether the admin turned GitHub sign-in on. It's off until they do. */
export async function githubSignInOn(): Promise<boolean> {
  const [settings] = await db.select({ on: appSettings.githubSignInEnabled }).from(appSettings);
  return settings?.on ?? false;
}

/** What people can sign in or connect with: the configured providers, GitHub only while the admin has it on. */
export async function getSignInProviders(): Promise<SocialProvider[]> {
  const configured = getConfiguredSocialProviders();
  if (!configured.includes("github") || (await githubSignInOn())) return configured;
  return configured.filter((provider) => provider !== "github");
}
