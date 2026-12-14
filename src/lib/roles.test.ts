import { describe, expect, it } from "vitest";
import { isAdminRole } from "@/lib/roles";

describe("isAdminRole", () => {
  it("finds admin among Better Auth's comma-separated roles", () => {
    expect(isAdminRole("admin")).toBe(true);
    expect(isAdminRole("user,admin")).toBe(true);
    expect(isAdminRole("user")).toBe(false);
    expect(isAdminRole("administrator")).toBe(false);
    expect(isAdminRole(null)).toBe(false);
    expect(isAdminRole(undefined)).toBe(false);
  });
});
