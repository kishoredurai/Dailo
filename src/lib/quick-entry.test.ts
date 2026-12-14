import { describe, expect, it } from "vitest";
import { matchProject, parseDuration, suggestProjects } from "@/lib/quick-entry";

const projects = [
  { id: "1", name: "Client Portal", colorHex: "#3b82f6" },
  { id: "2", name: "Client Onboarding", colorHex: "#10b981" },
  { id: "3", name: "Internal Tools", colorHex: "#f97316" },
  { id: "4", name: "Café Rebrand", colorHex: "#ec4899" },
];

describe("parseDuration", () => {
  it.each([
    ["5", 300],
    ["0.5", 30],
    [".5", 30],
    ["1,5", 90],
    ["24", 1440],
    ["45m", 45],
    ["90min", 90],
    ["1h", 60],
    ["2hrs", 120],
    ["1.5h", 90],
    ["1,5h", 90],
    ["0.25h", 15],
    ["1h30m", 90],
    ["1h30", 90],
    ["2h05m", 125],
    ["1:30", 90],
    ["0:45", 45],
    ["24h", 1440],
  ])("parses %s as %i minutes", (input, minutes) => {
    expect(parseDuration(input)).toBe(minutes);
  });

  it.each(["123", "25", "0", "0.001", "", "h", "1h60m", "25h", "0m", "1:75", "abc", "-1h", "1.5.5h", "5."])("rejects %j", (input) => {
    expect(parseDuration(input)).toBeNull();
  });
});

describe("matchProject", () => {
  it("matches exact handles, ignoring case and punctuation", () => {
    expect(matchProject("client-portal", projects)?.id).toBe("1");
    expect(matchProject("Client-Portal", projects)?.id).toBe("1");
    expect(matchProject("clientportal", projects)?.id).toBe("1");
  });

  it("matches an unambiguous prefix only", () => {
    expect(matchProject("int", projects)?.id).toBe("3");
    expect(matchProject("client", projects)).toBeNull();
    expect(matchProject("client-o", projects)?.id).toBe("2");
  });

  it("folds accents so @cafe finds Café Rebrand", () => {
    expect(matchProject("cafe-rebrand", projects)?.id).toBe("4");
    expect(matchProject("cafe", projects)?.id).toBe("4");
  });

  it("returns null for unknown or empty handles", () => {
    expect(matchProject("mobile", projects)).toBeNull();
    expect(matchProject("--", projects)).toBeNull();
  });
});

describe("suggestProjects", () => {
  it("ranks prefix matches before substring matches", () => {
    expect(suggestProjects("tool", projects).map((p) => p.id)).toEqual(["3"]);
    expect(suggestProjects("in", projects).map((p) => p.name)).toEqual(["Internal Tools", "Client Onboarding"]);
    expect(suggestProjects("cl", projects).map((p) => p.id)).toEqual(["2", "1"]);
  });

  it("lists every project for an empty query", () => {
    expect(suggestProjects("", projects)).toHaveLength(4);
  });
});
