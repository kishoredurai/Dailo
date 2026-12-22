/** `oidc` is the SSO provider: Keycloak or any other OpenID Connect one, set up with the OIDC_* variables. */
export type SocialProvider = "google" | "oidc" | "github";

/** In the order Dailo offers them. */
export const SOCIAL_PROVIDERS: SocialProvider[] = ["google", "oidc", "github"];

export const isSocialProvider = (id: string): id is SocialProvider => (SOCIAL_PROVIDERS as string[]).includes(id);

/**
 * Google and the SSO provider: they create accounts and sign in to the account with the same verified
 * email. GitHub only signs in people who connected it on their Profile.
 */
export const isPrimaryProvider = (provider: SocialProvider) => provider !== "github";

/** Names for buttons and messages. OIDC_NAME is runtime config, so call this on the server. */
export function providerLabels(): Record<SocialProvider, string> {
  return { google: "Google", oidc: process.env.OIDC_NAME?.trim() || "SSO", github: "GitHub" };
}

const orList = new Intl.ListFormat("en", { type: "disjunction" });

/** How people join, as in "Continue with Google or Keycloak": the primary providers among `available`, else Google. */
export function joinWith(available: SocialProvider[], labels: Record<SocialProvider, string>): string {
  const names = available.filter(isPrimaryProvider).map((provider) => labels[provider]);
  return orList.format(names.length > 0 ? names : [labels.google]);
}

/** Providers whose credentials are configured. Call at request time, not build time. */
export function getConfiguredSocialProviders(): SocialProvider[] {
  const { env } = process;
  const configured: Record<SocialProvider, boolean> = {
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    oidc: Boolean(env.OIDC_ISSUER && env.OIDC_CLIENT_ID && env.OIDC_CLIENT_SECRET),
    github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
  };
  return SOCIAL_PROVIDERS.filter((provider) => configured[provider]);
}
