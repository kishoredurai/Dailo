import { describe, expect, it } from "vitest";
import { type DayLog, groupDayLogs, summarizeLogs, workLogInputSchema } from "@/lib/work-logs";

const portal = { id: "p1", name: "Client Portal", colorHex: "#8b5cf6" };
const tools = { id: "p2", name: "internal tools", colorHex: "#10b981" };

let sequence = 0;
function log(overrides: Partial<DayLog> = {}): DayLog {
  sequence += 1;
  return {
    id: `log-${sequence}`,
    title: `Entry ${sequence}`,
    notes: null,
    durationMinutes: 30,
    workDate: "2026-12-13",
    project: null,
    ...overrides,
  };
}

describe("summarizeLogs", () => {
  it("adds up every entry and counts the projects worked on", () => {
    const summary = summarizeLogs([
      log({ project: portal, durationMinutes: 90 }),
      log({ project: portal, durationMinutes: 45 }),
      log({ project: tools, durationMinutes: 60 }),
      log({ durationMinutes: 15 }),
    ]);

    expect(summary).toEqual({ loggedMinutes: 210, entryCount: 4, projectCount: 2 });
  });

  it("handles an empty day", () => {
    expect(summarizeLogs([])).toEqual({ loggedMinutes: 0, entryCount: 0, projectCount: 0 });
  });
});

describe("groupDayLogs", () => {
  it("groups by project, sorted by name, with general work last", () => {
    const standup = log({ title: "Standup" });
    const fix = log({ project: tools, title: "Fix CI" });
    const review = log({ project: portal, title: "Review PR", durationMinutes: 60 });
    const plan = log({ project: portal, title: "Plan sprint", durationMinutes: 120 });

    const groups = groupDayLogs([standup, fix, review, plan]);

    expect(groups.map((group) => group.project?.name ?? "General")).toEqual([
      "Client Portal",
      "internal tools",
      "General",
    ]);
    expect(groups[0].logs.map((entry) => entry.title)).toEqual(["Review PR", "Plan sprint"]);
    expect(groups[0].loggedMinutes).toBe(180);
    expect(groups[2]).toMatchObject({ key: "general", project: null });
  });

  it("returns no groups for an empty day", () => {
    expect(groupDayLogs([])).toEqual([]);
  });
});

describe("workLogInputSchema", () => {
  const valid = {
    title: " Ship it ",
    notes: "",
    projectId: null,
    durationMinutes: 0,
    workDate: "2026-12-13",
  } as const;

  it("trims the title and turns empty notes into null", () => {
    expect(workLogInputSchema.parse(valid)).toMatchObject({ title: "Ship it", notes: null });
  });

  it("rejects dates outside the supported range and fractional minutes", () => {
    expect(workLogInputSchema.safeParse({ ...valid, workDate: "1999-12-31" }).success).toBe(false);
    expect(workLogInputSchema.safeParse({ ...valid, durationMinutes: 1.5 }).success).toBe(false);
    expect(workLogInputSchema.safeParse({ ...valid, projectId: "not-a-uuid" }).success).toBe(false);
  });

  it("ignores the status field older clients and backups still send", () => {
    expect(workLogInputSchema.parse({ ...valid, status: "TODO" })).not.toHaveProperty("status");
  });
});
