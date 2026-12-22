import "server-only";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { getConfiguredSocialProviders, type SocialProvider } from "@/lib/auth-providers";

/** Providers that only work while the admin has them on in Users. Google always works. */
export type SwitchedProvider = Exclude<SocialProvider, "google">;

/** Which of them the admin turned on. Both are off until they do. */
export async function getProviderSwitches(): Promise<Record<SwitchedProvider, boolean>> {
  const [settings] = await db
    .select({ oidc: appSettings.oidcSignInEnabled, github: appSettings.githubSignInEnabled })
    .from(appSettings);
  return { oidc: settings?.oidc ?? false, github: settings?.github ?? false };
}

/** What people can sign in or connect with: the configured providers the admin hasn't left off. */
export async function getSignInProviders(): Promise<SocialProvider[]> {
  const configured = getConfiguredSocialProviders();
  if (configured.every((provider) => provider === "google")) return configured;
  const switches = await getProviderSwitches();
  return configured.filter((provider) => provider === "google" || switches[provider]);
}
