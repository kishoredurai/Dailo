export type SocialProvider = "github" | "google";

/** Providers whose OAuth credentials are configured. Call at request time, not build time. */
export function getEnabledSocialProviders(): SocialProvider[] {
  const providers: SocialProvider[] = [];
  if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) providers.push("github");
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) providers.push("google");
  return providers;
}
