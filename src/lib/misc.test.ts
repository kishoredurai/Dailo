import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { formatDuration } from "@/lib/duration";
import { randomId } from "@/lib/ids";
import { projectInputSchema, projectSlug } from "@/lib/projects";
import { safeRedirectPath } from "@/lib/redirects";

describe("safeRedirectPath", () => {
  it("allows same-origin paths", () => {
    expect(safeRedirectPath("/projects")).toBe("/projects");
    expect(safeRedirectPath("/weekly?week=2026-W50")).toBe("/weekly?week=2026-W50");
  });

  it.each([null, undefined, "", "https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)"])(
    "falls back for %j",
    (next) => {
      expect(safeRedirectPath(next)).toBe("/");
    },
  );
});

describe("projectSlug", () => {
  it.each([
    ["Client Portal", "client-portal"],
    ["  ACME — Website v2!  ", "acme-website-v2"],
    ["Café Rebrand", "cafe-rebrand"],
    ["क्लाइंट पोर्टल", "क्लाइंट-पोर्टल"],
    ["!!!", ""],
  ])("%j → %j", (name, slug) => {
    expect(projectSlug(name)).toBe(slug);
  });
});

describe("projectInputSchema", () => {
  it("trims names and lowercases colors", () => {
    expect(projectInputSchema.parse({ name: "  Client Portal ", colorHex: "#3B82F6" })).toEqual({
      name: "Client Portal",
      colorHex: "#3b82f6",
    });
  });

  it("rejects names without letters or digits and invalid colors", () => {
    expect(projectInputSchema.safeParse({ name: "!!!", colorHex: "#3b82f6" }).success).toBe(false);
    expect(projectInputSchema.safeParse({ name: "Ok", colorHex: "blue" }).success).toBe(false);
    expect(projectInputSchema.safeParse({ name: "x".repeat(61), colorHex: "#3b82f6" }).success).toBe(false);
  });
});

describe("formatDuration", () => {
  it.each([
    [0, "0m"],
    [45, "45m"],
    [60, "1h"],
    [90, "1h 30m"],
    [1440, "24h"],
  ])("%i → %s", (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });
});

describe("randomId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns a v4 UUID", () => {
    expect(z.uuidv4().safeParse(randomId()).success).toBe(true);
  });

  it("falls back to getRandomValues outside secure contexts", () => {
    const { getRandomValues } = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: getRandomValues.bind(globalThis.crypto) });

    const ids = new Set(Array.from({ length: 50 }, () => randomId()));

    expect(ids.size).toBe(50);
    for (const id of ids) expect(z.uuidv4().safeParse(id).success).toBe(true);
  });
});
