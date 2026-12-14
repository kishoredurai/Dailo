import { z } from "zod";

/** Better Auth's scrypt format, which `make admin-password` writes: a hex salt and key. */
export const PASSWORD_HASH_PATTERN = /^[0-9a-f]{32}:[0-9a-f]{128}$/;

export const DEFAULT_ADMIN_NAME = "Admin";

export type AdminConfig = { email: string; name: string; passwordHash: string | null };

export type AdminConfigResult = { ok: true; config: AdminConfig; warnings: string[] } | { ok: false; reason: string };

type Env = Record<string, string | undefined>;

/** The fixed admin from ADMIN_EMAIL, ADMIN_PASSWORD_HASH and ADMIN_NAME. */
export function readAdminConfig(env: Env = process.env): AdminConfigResult {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) return { ok: false, reason: "ADMIN_EMAIL isn't set, so there's no admin account. Run make admin-password." };
  if (!z.email().safeParse(email).success) return { ok: false, reason: "ADMIN_EMAIL isn't an email address." };

  const warnings: string[] = [];
  let passwordHash = env.ADMIN_PASSWORD_HASH?.trim() || null;
  if (!passwordHash) {
    warnings.push("ADMIN_PASSWORD_HASH isn't set, so the admin can't sign in with a password. Run make admin-password.");
  } else if (!PASSWORD_HASH_PATTERN.test(passwordHash)) {
    warnings.push("ADMIN_PASSWORD_HASH isn't a hash from make admin-password, so the admin password was left as it was.");
    passwordHash = null;
  }

  return { ok: true, config: { email, name: env.ADMIN_NAME?.trim() || DEFAULT_ADMIN_NAME, passwordHash }, warnings };
}

/** ADMIN_EMAIL the way accounts store emails, or null when it isn't set to an email. */
export function adminEmail(env: Env = process.env): string | null {
  const result = readAdminConfig(env);
  return result.ok ? result.config.email : null;
}
