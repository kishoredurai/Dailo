import { z } from "zod";

export const DEFAULT_ADMIN_NAME = "Admin";

export type AdminConfig = { email: string; name: string };

export type AdminConfigResult = { ok: true; config: AdminConfig; warnings: string[] } | { ok: false; reason: string };

type Env = Record<string, string | undefined>;

/** The fixed admin from ADMIN_EMAIL and ADMIN_NAME, who signs in with that email's Google account. */
export function readAdminConfig(env: Env = process.env): AdminConfigResult {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) return { ok: false, reason: "ADMIN_EMAIL isn't set, so there's no admin account." };
  if (!z.email().safeParse(email).success) return { ok: false, reason: "ADMIN_EMAIL isn't an email address." };

  const warnings = env.ADMIN_PASSWORD_HASH?.trim()
    ? ["ADMIN_PASSWORD_HASH isn't used anymore, since the admin signs in with Google. You can remove it."]
    : [];
  return { ok: true, config: { email, name: env.ADMIN_NAME?.trim() || DEFAULT_ADMIN_NAME }, warnings };
}
