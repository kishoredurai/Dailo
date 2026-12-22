export type SocialProvider = "github" | "google";

/** Google first: every account starts with it. */
export const SOCIAL_PROVIDERS: SocialProvider[] = ["google", "github"];

export const SOCIAL_PROVIDER_LABELS: Record<SocialProvider, string> = { github: "GitHub", google: "Google" };

export const isSocialProvider = (id: string): id is SocialProvider => Object.hasOwn(SOCIAL_PROVIDER_LABELS, id);

/** Providers whose OAuth credentials are configured. Call at request time, not build time. */
export function getConfiguredSocialProviders(): SocialProvider[] {
  const providers: SocialProvider[] = [];
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) providers.push("google");
  if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) providers.push("github");
  return providers;
}
