import { describe, expect, it } from "vitest";
import { readAdminConfig } from "@/lib/admin-config";

describe("readAdminConfig", () => {
  it("reads the admin from .env, tidying the email and calling them Admin unless named", () => {
    expect(readAdminConfig({ ADMIN_EMAIL: " Kishore@Example.test " })).toEqual({
      ok: true,
      config: { email: "kishore@example.test", name: "Admin" },
      warnings: [],
    });
    expect(readAdminConfig({ ADMIN_EMAIL: "a@example.test", ADMIN_NAME: " Kishore " })).toMatchObject({
      config: { name: "Kishore" },
    });
  });

  it("has no admin without an email", () => {
    expect(readAdminConfig({})).toEqual({ ok: false, reason: "ADMIN_EMAIL isn't set, so there's no admin account." });
    expect(readAdminConfig({ ADMIN_EMAIL: "  " })).toMatchObject({ ok: false });
    expect(readAdminConfig({ ADMIN_EMAIL: "not an email" })).toEqual({ ok: false, reason: "ADMIN_EMAIL isn't an email address." });
  });

  it("points out that ADMIN_PASSWORD_HASH can go, since the admin signs in with Google", () => {
    expect(readAdminConfig({ ADMIN_EMAIL: "a@example.test", ADMIN_PASSWORD_HASH: "left from before" })).toEqual({
      ok: true,
      config: { email: "a@example.test", name: "Admin" },
      warnings: ["ADMIN_PASSWORD_HASH isn't used anymore, since the admin signs in with Google. You can remove it."],
    });
    expect(readAdminConfig({ ADMIN_EMAIL: "a@example.test", ADMIN_PASSWORD_HASH: " " })).toMatchObject({ warnings: [] });
  });
});
