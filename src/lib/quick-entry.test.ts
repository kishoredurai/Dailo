import { describe, expect, it } from "vitest";
import {
  matchProject,
  parseDuration,
  parseQuickEntry,
  replaceToken,
  setToken,
  stripStatusTokens,
  suggestProjects,
  tokenAtCaret,
} from "@/lib/quick-entry";

const projects = [
  { id: "1", name: "Client Portal", colorHex: "#3b82f6" },
  { id: "2", name: "Client Onboarding", colorHex: "#10b981" },
  { id: "3", name: "Internal Tools", colorHex: "#f97316" },
  { id: "4", name: "Café Rebrand", colorHex: "#ec4899" },
];

describe("parseDuration", () => {
  it.each([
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

  it.each(["123", "", "h", "1h60m", "25h", "0m", "1:75", "abc", "-1h", "1.5.5h"])("rejects %j", (input) => {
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

describe("parseQuickEntry", () => {
  it("extracts project, duration and status and keeps the rest as the title", () => {
    expect(parseQuickEntry("Fix invoice export @client-portal #1h30m !todo", projects)).toEqual({
      title: "Fix invoice export",
      project: projects[0],
      durationMinutes: 90,
      status: "TODO",
      unknownHandles: [],
    });
  });

  it("treats entries without a project as general work", () => {
    const parsed = parseQuickEntry("Team standup #15m", projects);
    expect(parsed.project).toBeNull();
    expect(parsed.title).toBe("Team standup");
    expect(parsed.durationMinutes).toBe(15);
    expect(parsed.status).toBeNull();
  });

  it("works with tokens anywhere in the text", () => {
    const parsed = parseQuickEntry("#45m @internal-tools Set up CI cache", projects);
    expect(parsed).toMatchObject({ title: "Set up CI cache", durationMinutes: 45, project: projects[2] });
  });

  it("leaves issue numbers and unknown handles in the title", () => {
    const parsed = parseQuickEntry("Review PR #123 with @alice @client-portal", projects);
    expect(parsed.title).toBe("Review PR #123 with @alice");
    expect(parsed.durationMinutes).toBeNull();
    expect(parsed.project).toEqual(projects[0]);
    expect(parsed.unknownHandles).toEqual(["alice"]);
  });

  it("uses the first project and duration, keeping later ones as text", () => {
    const parsed = parseQuickEntry("Sync @client-portal @internal-tools #1h #2h", projects);
    expect(parsed.project).toEqual(projects[0]);
    expect(parsed.durationMinutes).toBe(60);
    expect(parsed.title).toBe("Sync @internal-tools #2h");
    expect(parsed.unknownHandles).toEqual([]);
  });

  it("ignores trailing punctuation on tokens", () => {
    const parsed = parseQuickEntry("Shipped login @client-portal, took #2h.", projects);
    expect(parsed.title).toBe("Shipped login took");
    expect(parsed.project).toEqual(projects[0]);
    expect(parsed.durationMinutes).toBe(120);
  });

  it("does not mistake email addresses for project handles", () => {
    const parsed = parseQuickEntry("Reply to ops@client.com", projects);
    expect(parsed.title).toBe("Reply to ops@client.com");
    expect(parsed.project).toBeNull();
  });

  it("recognises status aliases case-insensitively", () => {
    expect(parseQuickEntry("Draft spec !WIP", projects).status).toBe("IN_PROGRESS");
    expect(parseQuickEntry("Draft spec !doing", projects).status).toBe("IN_PROGRESS");
    expect(parseQuickEntry("Draft spec !done", projects).status).toBe("DONE");
  });

  it("collapses extra whitespace", () => {
    expect(parseQuickEntry("  Write   docs  #30m ", projects).title).toBe("Write docs");
  });
});

describe("tokenAtCaret", () => {
  it("finds the project token being typed", () => {
    expect(tokenAtCaret("Fix bug @cli", 12)).toEqual({ kind: "project", query: "cli", start: 8, end: 12 });
  });

  it("only uses text before the caret as the query", () => {
    expect(tokenAtCaret("Fix @client-portal now", 9)).toEqual({ kind: "project", query: "clie", start: 4, end: 18 });
  });

  it("finds duration tokens", () => {
    expect(tokenAtCaret("Standup #1", 10)).toEqual({ kind: "duration", query: "1", start: 8, end: 10 });
  });

  it("returns null outside tokens", () => {
    expect(tokenAtCaret("Fix bug", 3)).toBeNull();
    expect(tokenAtCaret("Fix bug ", 8)).toBeNull();
  });
});

describe("replaceToken", () => {
  it("completes a token at the end and adds a trailing space", () => {
    expect(replaceToken("Fix @cli", { start: 4, end: 8 }, "@client-portal")).toEqual({
      text: "Fix @client-portal ",
      caret: 19,
    });
  });

  it("reuses an existing following space", () => {
    expect(replaceToken("Fix @cli now", { start: 4, end: 8 }, "@client-portal")).toEqual({
      text: "Fix @client-portal now",
      caret: 19,
    });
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

describe("setToken", () => {
  it("appends a token when the entry has none", () => {
    expect(setToken("Fix bug", "project", "@internal-tools", projects)).toBe("Fix bug @internal-tools ");
    expect(setToken("", "duration", "#30m", projects)).toBe("#30m ");
  });

  it("replaces the existing token of the same kind in place", () => {
    expect(setToken("Fix @client-portal bug #1h", "project", "@internal-tools", projects)).toBe(
      "Fix @internal-tools bug #1h ",
    );
    expect(setToken("Fix bug #1h #123", "duration", "#2h", projects)).toBe("Fix bug #2h #123 ");
  });

  it("does not treat unknown handles as the project token", () => {
    expect(setToken("Pair with @alice", "project", "@client-portal", projects)).toBe(
      "Pair with @alice @client-portal ",
    );
  });
});

describe("stripStatusTokens", () => {
  it("removes status tokens and keeps the rest", () => {
    expect(stripStatusTokens("Draft spec !todo @client-portal")).toBe("Draft spec @client-portal");
  });
});
