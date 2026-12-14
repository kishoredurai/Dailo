import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { formatDuration, formatHours } from "@/lib/duration";
import { randomId } from "@/lib/ids";
import { projectInputSchema, projectSlug } from "@/lib/projects";
import { postSignInPath, safeRedirectPath, welcomePath } from "@/lib/redirects";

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

describe("postSignInPath", () => {
  it("keeps safe app paths", () => {
    expect(postSignInPath("/weekly?week=2026-W50")).toBe("/weekly?week=2026-W50");
    expect(postSignInPath("/login-history")).toBe("/login-history");
  });

  it.each(["/login", "/register?x=1", "/welcome", "/welcome/", "/welcome?next=%2Fwelcome", "//evil.com", null])(
    "goes home instead of %j",
    (next) => {
      expect(postSignInPath(next)).toBe("/");
    },
  );
});

describe("welcomePath", () => {
  it("carries the destination through the welcome screen", () => {
    expect(welcomePath("/projects")).toBe("/welcome?next=%2Fprojects");
    expect(welcomePath("/weekly?week=2026-W50")).toBe("/welcome?next=%2Fweekly%3Fweek%3D2026-W50");
  });

  it("drops the destination when it's home or unsafe", () => {
    expect(welcomePath(null)).toBe("/welcome");
    expect(welcomePath("/")).toBe("/welcome");
    expect(welcomePath("https://evil.com")).toBe("/welcome");
  });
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
    [0, "0h"],
    [15, "0.25h"],
    [30, "0.5h"],
    [50, "0.83h"],
    [60, "1h"],
    [330, "5.5h"],
    [1440, "24h"],
  ])("%i → %s", (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });

  it("writes the hours alone for inputs", () => {
    expect(formatHours(480)).toBe("8");
    expect(formatHours(90)).toBe("1.5");
    expect(formatHours(0)).toBe("0");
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
