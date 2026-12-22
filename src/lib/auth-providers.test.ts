import { afterEach, describe, expect, it, vi } from "vitest";
import { getConfiguredSocialProviders, joinWith, providerLabels } from "@/lib/auth-providers";

afterEach(() => vi.unstubAllEnvs());

const SETTINGS = {
  GOOGLE_CLIENT_ID: "google-id",
  GOOGLE_CLIENT_SECRET: "google-secret",
  OIDC_ISSUER: "https://sso.example.test/realms/dailo",
  OIDC_CLIENT_ID: "dailo",
  OIDC_CLIENT_SECRET: "sso-secret",
  GITHUB_CLIENT_ID: "github-id",
  GITHUB_CLIENT_SECRET: "github-secret",
};

function setUp(overrides: Partial<Record<keyof typeof SETTINGS, string>> = {}) {
  for (const [key, value] of Object.entries({ ...SETTINGS, ...overrides })) vi.stubEnv(key, value);
}

describe("getConfiguredSocialProviders", () => {
  it("offers Google, then the SSO provider, then GitHub, once each has its settings", () => {
    setUp();
    expect(getConfiguredSocialProviders()).toEqual(["google", "oidc", "github"]);
  });

  it("leaves out the SSO provider without its issuer, client ID or secret", () => {
    for (const missing of ["OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET"] as const) {
      setUp({ [missing]: "" });
      expect(getConfiguredSocialProviders()).toEqual(["google", "github"]);
    }
  });
});

describe("providerLabels", () => {
  it("names the SSO provider after OIDC_NAME, or SSO without one", () => {
    vi.stubEnv("OIDC_NAME", " Keycloak ");
    expect(providerLabels()).toEqual({ google: "Google", oidc: "Keycloak", github: "GitHub" });
    vi.stubEnv("OIDC_NAME", " ");
    expect(providerLabels().oidc).toBe("SSO");
  });
});

describe("joinWith", () => {
  const labels = { google: "Google", oidc: "Keycloak", github: "GitHub" };

  it("names the providers people join with, which GitHub isn't", () => {
    expect(joinWith(["google", "oidc", "github"], labels)).toBe("Google or Keycloak");
    expect(joinWith(["google", "github"], labels)).toBe("Google");
    expect(joinWith(["oidc"], labels)).toBe("Keycloak");
  });

  it("falls back to Google when none of them is on", () => {
    expect(joinWith(["github"], labels)).toBe("Google");
    expect(joinWith([], labels)).toBe("Google");
  });
});
