import { describe, expect, it } from "vitest";
import { displayNameSchema, timeZoneSchema } from "@/lib/profile";

describe("displayNameSchema", () => {
  it("trims the name", () => {
    expect(displayNameSchema.parse("  Kishore K  ")).toBe("Kishore K");
  });

  it("needs something other than spaces and keeps names to 100 characters", () => {
    expect(displayNameSchema.safeParse("   ").error?.issues[0].message).toBe("Enter a name.");
    expect(displayNameSchema.safeParse("x".repeat(100)).success).toBe(true);
    expect(displayNameSchema.safeParse("x".repeat(101)).error?.issues[0].message).toBe("Use at most 100 characters.");
  });
});

describe("timeZoneSchema", () => {
  it("accepts known time zones and refuses made-up ones", () => {
    expect(timeZoneSchema.safeParse("America/New_York").success).toBe(true);
    expect(timeZoneSchema.safeParse("UTC").success).toBe(true);
    expect(timeZoneSchema.safeParse("Mars/Olympus").success).toBe(false);
  });
});
