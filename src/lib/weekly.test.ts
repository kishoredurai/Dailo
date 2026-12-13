import { describe, expect, it } from "vitest";
import { buildWeeklyMatrix, rollupEntries, weeklyMarkdown } from "@/lib/weekly";
import type { DayLog } from "@/lib/work-logs";

const portal = { id: "p1", name: "Client Portal", colorHex: "#8b5cf6" };
const tools = { id: "p2", name: "Internal Tools", colorHex: "#10b981" };
const WEEK_START = "2026-12-07";

let sequence = 0;
function entry(overrides: Partial<DayLog>): DayLog {
  sequence += 1;
  return {
    id: `log-${sequence}`,
    title: `Entry ${sequence}`,
    notes: null,
    status: "DONE",
    durationMinutes: 30,
    workDate: WEEK_START,
    project: null,
    ...overrides,
  };
}

const entries = [
  entry({ project: portal, title: "Build login page", durationMinutes: 150, workDate: "2026-12-07" }),
  entry({
    project: portal,
    title: "Fix invoice export bug",
    durationMinutes: 90,
    workDate: "2026-12-11",
    notes: "Customer: ACME\nShipped in v2.3",
  }),
  entry({ title: "Team standup", durationMinutes: 15, workDate: "2026-12-11" }),
  entry({ project: tools, title: "Upgrade CI runners", durationMinutes: 45, workDate: "2026-12-12", status: "IN_PROGRESS" }),
  entry({ project: portal, title: "Plan Q1 roadmap", durationMinutes: 60, workDate: "2026-12-13", status: "TODO" }),
];

describe("rollupEntries", () => {
  it("sums logged and planned minutes per project and day", () => {
    const cells = rollupEntries([
      ...entries,
      entry({ project: portal, durationMinutes: 30, workDate: "2026-12-07", status: "IN_PROGRESS" }),
    ]);

    expect(cells).toContainEqual({
      project: portal,
      workDate: "2026-12-07",
      loggedMinutes: 180,
      plannedMinutes: 0,
      count: 2,
    });
    expect(cells).toContainEqual({ project: portal, workDate: "2026-12-13", loggedMinutes: 0, plannedMinutes: 60, count: 1 });
    expect(cells).toContainEqual({ project: null, workDate: "2026-12-11", loggedMinutes: 15, plannedMinutes: 0, count: 1 });
  });
});

describe("buildWeeklyMatrix", () => {
  it("lays out minutes per project and day, busiest project first and general work last", () => {
    const matrix = buildWeeklyMatrix(WEEK_START, rollupEntries(entries));

    expect(matrix.days).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
    expect(matrix.rows.map((row) => row.project?.name ?? "General")).toEqual(["Client Portal", "Internal Tools", "General"]);
    expect(matrix.rows[0]).toMatchObject({
      minutesByDay: [150, 0, 0, 0, 90, 0, 0],
      totalMinutes: 240,
      plannedMinutes: 60,
      entryCount: 3,
    });
    expect(matrix.dayTotals).toEqual([150, 0, 0, 0, 105, 45, 0]);
    expect(matrix).toMatchObject({ totalMinutes: 300, plannedMinutes: 60, entryCount: 5 });
  });

  it("ignores cells outside the week", () => {
    const matrix = buildWeeklyMatrix(WEEK_START, rollupEntries([entry({ workDate: "2026-12-14" })]));

    expect(matrix.rows).toEqual([]);
    expect(matrix.totalMinutes).toBe(0);
  });
});

describe("weeklyMarkdown", () => {
  it("renders a time table and each project's entries", () => {
    const matrix = buildWeeklyMatrix(WEEK_START, rollupEntries(entries));

    expect(weeklyMarkdown(matrix, entries)).toBe(
      [
        "# Week 50 · Dec 7 – 13, 2026",
        "",
        "**Logged:** 5h · **Entries:** 5 · **Planned:** 1h",
        "",
        "| Project | Mon 7 | Tue 8 | Wed 9 | Thu 10 | Fri 11 | Sat 12 | Sun 13 | Total |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        "| Client Portal | 2h 30m | – | – | – | 1h 30m | – | – | **4h** |",
        "| Internal Tools | – | – | – | – | – | 45m | – | **45m** |",
        "| General | – | – | – | – | 15m | – | – | **15m** |",
        "| **Total** | **2h 30m** | – | – | – | **1h 45m** | **45m** | – | **5h** |",
        "",
        "## Client Portal (4h)",
        "",
        "- [x] Mon, Dec 7: Build login page (2h 30m)",
        "- [x] Fri, Dec 11: Fix invoice export bug (1h 30m)",
        "  > Customer: ACME",
        "  > Shipped in v2.3",
        "- [ ] Sun, Dec 13: Plan Q1 roadmap (~1h, to do)",
        "",
        "## Internal Tools (45m)",
        "",
        "- [ ] Sat, Dec 12: Upgrade CI runners (45m, in progress)",
        "",
        "## General (15m)",
        "",
        "- [x] Fri, Dec 11: Team standup (15m)",
        "",
      ].join("\n"),
    );
  });

  it("escapes pipes in project names inside the table", () => {
    const pipe = { id: "p3", name: "R&D | Labs", colorHex: "#64748b" };
    const logs = [entry({ project: pipe, durationMinutes: 60 })];

    const markdown = weeklyMarkdown(buildWeeklyMatrix(WEEK_START, rollupEntries(logs)), logs);

    expect(markdown).toContain("| R&D \\| Labs | 1h |");
    expect(markdown).toContain("## R&D | Labs (1h)");
  });

  it("says so when nothing was logged", () => {
    expect(weeklyMarkdown(buildWeeklyMatrix(WEEK_START, []), [])).toBe(
      "# Week 50 · Dec 7 – 13, 2026\n\nNothing logged this week.\n",
    );
  });
});
