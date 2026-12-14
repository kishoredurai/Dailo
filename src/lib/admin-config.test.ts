import { describe, expect, it } from "vitest";
import { adminEmail, readAdminConfig } from "@/lib/admin-config";

const HASH = `${"a1".repeat(16)}:${"b2".repeat(64)}`;

describe("readAdminConfig", () => {
  it("reads the admin from .env, tidying the email and calling them Admin unless named", () => {
    expect(readAdminConfig({ ADMIN_EMAIL: " Kishore@Example.test ", ADMIN_PASSWORD_HASH: ` ${HASH} ` })).toEqual({
      ok: true,
      config: { email: "kishore@example.test", name: "Admin", passwordHash: HASH },
      warnings: [],
    });
    expect(readAdminConfig({ ADMIN_EMAIL: "a@example.test", ADMIN_PASSWORD_HASH: HASH, ADMIN_NAME: " Kishore " })).toMatchObject({
      config: { name: "Kishore" },
    });
  });

  it("has no admin without an email", () => {
    expect(readAdminConfig({})).toEqual({
      ok: false,
      reason: "ADMIN_EMAIL isn't set, so there's no admin account. Run make admin-password.",
    });
    expect(readAdminConfig({ ADMIN_EMAIL: "  " })).toMatchObject({ ok: false });
    expect(readAdminConfig({ ADMIN_EMAIL: "not an email" })).toEqual({ ok: false, reason: "ADMIN_EMAIL isn't an email address." });
  });

  it("keeps the admin's current password, with a warning, when the hash is missing or not a hash", () => {
    expect(readAdminConfig({ ADMIN_EMAIL: "a@example.test" })).toEqual({
      ok: true,
      config: { email: "a@example.test", name: "Admin", passwordHash: null },
      warnings: ["ADMIN_PASSWORD_HASH isn't set, so the admin can't sign in with a password. Run make admin-password."],
    });
    expect(readAdminConfig({ ADMIN_EMAIL: "a@example.test", ADMIN_PASSWORD_HASH: "a plain password" })).toMatchObject({
      config: { passwordHash: null },
      warnings: ["ADMIN_PASSWORD_HASH isn't a hash from make admin-password, so the admin password was left as it was."],
    });
    expect(readAdminConfig({ ADMIN_EMAIL: "a@example.test", ADMIN_PASSWORD_HASH: HASH.toUpperCase() })).toMatchObject({
      config: { passwordHash: null },
    });
  });
});

describe("adminEmail", () => {
  it("is ADMIN_EMAIL the way accounts store emails, or null without one", () => {
    expect(adminEmail({ ADMIN_EMAIL: " Admin@Example.test" })).toBe("admin@example.test");
    expect(adminEmail({ ADMIN_EMAIL: "nope" })).toBeNull();
    expect(adminEmail({})).toBeNull();
  });
});
