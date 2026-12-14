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
    content: `Entry ${sequence}`,
    durationMinutes: 30,
    workDate: WEEK_START,
    project: null,
    ...overrides,
  };
}

const entries = [
  entry({
    project: portal,
    content: "- Built the login page\n- Wired up SSO",
    durationMinutes: 150,
    workDate: "2026-12-07",
  }),
  entry({
    project: portal,
    content: "Fixed invoice export bug\n\nCustomer: ACME\nShipped in v2.3\n\n#blocker waiting on a test account",
    durationMinutes: 90,
    workDate: "2026-12-11",
  }),
  entry({ content: "Team standup", durationMinutes: 15, workDate: "2026-12-11" }),
  entry({
    project: tools,
    content: "1. Upgraded CI runners\n2. #note reboot them weekly",
    durationMinutes: 45,
    workDate: "2026-12-12",
  }),
  entry({ project: portal, content: "Plan Q1 roadmap", durationMinutes: 0, workDate: "2026-12-13" }),
];

describe("rollupEntries", () => {
  it("sums minutes and counts entries per project and day", () => {
    const cells = rollupEntries([...entries, entry({ project: portal, durationMinutes: 30, workDate: "2026-12-07" })]);

    expect(cells).toContainEqual({ project: portal, workDate: "2026-12-07", loggedMinutes: 180, count: 2 });
    expect(cells).toContainEqual({ project: portal, workDate: "2026-12-13", loggedMinutes: 0, count: 1 });
    expect(cells).toContainEqual({ project: null, workDate: "2026-12-11", loggedMinutes: 15, count: 1 });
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
      entryCount: 3,
    });
    expect(matrix.dayTotals).toEqual([150, 0, 0, 0, 105, 45, 0]);
    expect(matrix).toMatchObject({ totalMinutes: 300, entryCount: 5 });
  });

  it("ignores cells outside the week", () => {
    const matrix = buildWeeklyMatrix(WEEK_START, rollupEntries([entry({ workDate: "2026-12-14" })]));

    expect(matrix.rows).toEqual([]);
    expect(matrix.totalMinutes).toBe(0);
  });
});

describe("weeklyMarkdown", () => {
  it("renders a time table, the week's blockers and notes, and each project's entries by day", () => {
    const matrix = buildWeeklyMatrix(WEEK_START, rollupEntries(entries));

    expect(weeklyMarkdown(matrix, entries)).toBe(
      [
        "# Week 2 of December · Dec 7 – 13, 2026",
        "",
        "**Logged:** 5h · **Entries:** 5",
        "",
        "| Project | Mon 7 | Tue 8 | Wed 9 | Thu 10 | Fri 11 | Sat 12 | Sun 13 | Total |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        "| Client Portal | 2.5h | – | – | – | 1.5h | – | – | **4h** |",
        "| Internal Tools | – | – | – | – | – | 0.75h | – | **0.75h** |",
        "| General | – | – | – | – | 0.25h | – | – | **0.25h** |",
        "| **Total** | **2.5h** | – | – | – | **1.75h** | **0.75h** | – | **5h** |",
        "",
        "## Blockers",
        "",
        "- Client Portal · Fri, Dec 11: waiting on a test account",
        "",
        "## Notes",
        "",
        "- Internal Tools · Sat, Dec 12: reboot them weekly",
        "",
        "## Client Portal (4h)",
        "",
        "### Mon, Dec 7 · 2.5h",
        "",
        "- Built the login page",
        "- Wired up SSO",
        "",
        "### Fri, Dec 11 · 1.5h",
        "",
        "Fixed invoice export bug",
        "",
        "Customer: ACME",
        "Shipped in v2.3",
        "",
        "**Blockers**",
        "",
        "- waiting on a test account",
        "",
        "### Sun, Dec 13",
        "",
        "Plan Q1 roadmap",
        "",
        "## Internal Tools (0.75h)",
        "",
        "### Sat, Dec 12 · 0.75h",
        "",
        "1. Upgraded CI runners",
        "",
        "**Notes**",
        "",
        "- reboot them weekly",
        "",
        "## General (0.25h)",
        "",
        "### Fri, Dec 11 · 0.25h",
        "",
        "Team standup",
        "",
      ].join("\n"),
    );
  });

  it("leaves out the blocker and note sections when nothing is tagged", () => {
    const logs = [entry({ project: portal, content: "Quiet day", durationMinutes: 60 })];
    const markdown = weeklyMarkdown(buildWeeklyMatrix(WEEK_START, rollupEntries(logs)), logs);

    expect(markdown).not.toContain("## Blockers");
    expect(markdown).not.toContain("## Notes");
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
      "# Week 2 of December · Dec 7 – 13, 2026\n\nNothing logged this week.\n",
    );
  });
});
