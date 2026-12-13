import { describe, expect, it } from "vitest";
import { type DayLog, groupDayLogs, summarizeLogs, toggledStatus, workLogInputSchema } from "@/lib/work-logs";

const portal = { id: "p1", name: "Client Portal", colorHex: "#8b5cf6" };
const tools = { id: "p2", name: "internal tools", colorHex: "#10b981" };

let sequence = 0;
function log(overrides: Partial<DayLog> = {}): DayLog {
  sequence += 1;
  return {
    id: `log-${sequence}`,
    title: `Entry ${sequence}`,
    notes: null,
    status: "DONE",
    durationMinutes: 30,
    workDate: "2026-12-13",
    project: null,
    ...overrides,
  };
}

describe("summarizeLogs", () => {
  it("separates logged time from planned TODO time", () => {
    const summary = summarizeLogs([
      log({ status: "DONE", durationMinutes: 90 }),
      log({ status: "IN_PROGRESS", durationMinutes: 45 }),
      log({ status: "TODO", durationMinutes: 60 }),
    ]);

    expect(summary).toEqual({ loggedMinutes: 135, plannedMinutes: 60, doneCount: 1, total: 3 });
  });

  it("handles an empty day", () => {
    expect(summarizeLogs([])).toEqual({ loggedMinutes: 0, plannedMinutes: 0, doneCount: 0, total: 0 });
  });
});

describe("groupDayLogs", () => {
  it("groups by project, sorted by name, with general work last", () => {
    const standup = log({ title: "Standup" });
    const fix = log({ project: tools, title: "Fix CI" });
    const review = log({ project: portal, title: "Review PR", durationMinutes: 60 });
    const plan = log({ project: portal, title: "Plan sprint", status: "TODO", durationMinutes: 120 });

    const groups = groupDayLogs([standup, fix, review, plan]);

    expect(groups.map((group) => group.project?.name ?? "General")).toEqual([
      "Client Portal",
      "internal tools",
      "General",
    ]);
    expect(groups[0].logs.map((entry) => entry.title)).toEqual(["Review PR", "Plan sprint"]);
    expect(groups[0].loggedMinutes).toBe(60);
    expect(groups[2]).toMatchObject({ key: "general", project: null });
  });

  it("returns no groups for an empty day", () => {
    expect(groupDayLogs([])).toEqual([]);
  });
});

describe("toggledStatus", () => {
  it("checks open entries off and reopens finished ones", () => {
    expect(toggledStatus("TODO")).toBe("DONE");
    expect(toggledStatus("IN_PROGRESS")).toBe("DONE");
    expect(toggledStatus("DONE")).toBe("TODO");
  });
});

describe("workLogInputSchema", () => {
  const valid = {
    title: " Ship it ",
    notes: "",
    projectId: null,
    status: "DONE",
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
});
