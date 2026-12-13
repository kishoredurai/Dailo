import { describe, expect, it } from "vitest";
import { checkNewPassword } from "@/lib/passwords";

describe("checkNewPassword", () => {
  it("accepts a new password that is long enough and confirmed", () => {
    expect(checkNewPassword({ newPassword: "correct horse", confirmPassword: "correct horse" })).toEqual({});
    expect(
      checkNewPassword({ currentPassword: "old password", newPassword: "correct horse", confirmPassword: "correct horse" }),
    ).toEqual({});
  });

  it("enforces the length limits on the new password", () => {
    expect(checkNewPassword({ newPassword: "short", confirmPassword: "short" })).toEqual({
      newPassword: "Use at least 8 characters.",
    });
    const long = "x".repeat(129);
    expect(checkNewPassword({ newPassword: long, confirmPassword: long })).toEqual({
      newPassword: "Use at most 128 characters.",
    });
  });

  it("asks for a password that differs from the current one", () => {
    expect(
      checkNewPassword({ currentPassword: "same password", newPassword: "same password", confirmPassword: "same password" }),
    ).toEqual({ newPassword: "That's your current password. Choose a new one." });
  });

  it("flags a confirmation that doesn't match", () => {
    expect(checkNewPassword({ newPassword: "correct horse", confirmPassword: "correct horse!" })).toEqual({
      confirmPassword: "The passwords don't match.",
    });
  });
});
