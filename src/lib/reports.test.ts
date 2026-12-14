import { describe, expect, it } from "vitest";
import {
  monthRange,
  reportCsv,
  reportFilename,
  reportMarkdown,
  reportRequestSchema,
  reportTitle,
  weekRange,
} from "@/lib/reports";
import { buildWeeklyMatrix, rollupEntries, weeklyMarkdown } from "@/lib/weekly";
import type { DayLog } from "@/lib/work-logs";

const portal = { id: "p1", name: "Client Portal", colorHex: "#8b5cf6" };

let sequence = 0;
function entry(overrides: Partial<DayLog>): DayLog {
  sequence += 1;
  return {
    id: `log-${sequence}`,
    content: `Entry ${sequence}`,
    durationMinutes: 60,
    workDate: "2026-12-14",
    project: null,
    ...overrides,
  };
}

describe("report requests", () => {
  it("takes up to 366 days in either format", () => {
    expect(reportRequestSchema.parse({ from: "2024-01-01", to: "2024-12-31", format: "csv" })).toEqual({
      from: "2024-01-01",
      to: "2024-12-31",
      format: "csv",
    });
    expect(reportRequestSchema.safeParse({ from: "2026-12-14", to: "2026-12-14", format: "md" }).success).toBe(true);
  });

  it.each([
    [{ from: "2026-12-15", to: "2026-12-14", format: "md" }, "The first day can't be after the last."],
    [{ from: "2025-12-13", to: "2026-12-14", format: "md" }, "A report can cover at most 366 days."],
    [{ from: "2026-02-30", to: "2026-12-14", format: "md" }, "Pick the first day."],
    [{ from: "2026-12-14", to: "2026-12-20", format: "pdf" }, "Pick Markdown or CSV."],
  ])("refuses %o", (input, message) => {
    const result = reportRequestSchema.safeParse(input);
    expect(result.error?.issues[0]?.message).toBe(message);
  });
});

describe("report ranges and names", () => {
  it("covers whole weeks and months", () => {
    expect(weekRange("2026-12-14")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(monthRange("2026-02-01")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2028-02-01")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("names whole weeks and months, and spells out other ranges", () => {
    expect(reportTitle("2026-12-14", "2026-12-20")).toBe("Week 3 of December · Dec 14 – 20, 2026");
    expect(reportTitle("2026-12-01", "2026-12-31")).toBe("December 2026");
    expect(reportTitle("2026-12-15", "2026-12-21")).toBe("Dec 15 – 21, 2026");
    expect(reportTitle("2026-12-01", "2026-12-14")).toBe("Dec 1 – 14, 2026");
    expect(reportTitle("2026-12-14", "2026-12-14")).toBe("Dec 14, 2026");
  });

  it("names files after the days they cover", () => {
    expect(reportFilename({ from: "2026-12-01", to: "2026-12-14", format: "csv" })).toBe(
      "dailo-report-2026-12-01-to-2026-12-14.csv",
    );
    expect(reportFilename({ from: "2026-12-14", to: "2026-12-14", format: "md" })).toBe("dailo-report-2026-12-14.md");
  });
});

describe("reportMarkdown", () => {
  it("is the weekly report for a whole week", () => {
    const logs = [entry({ project: portal, durationMinutes: 480, content: "Shipped\n#blocker no keys" })];

    expect(reportMarkdown("2026-12-14", "2026-12-20", logs)).toBe(
      weeklyMarkdown(buildWeeklyMatrix("2026-12-14", rollupEntries(logs)), logs),
    );
  });

  it("totals each project for longer ranges", () => {
    const logs = [
      entry({ project: portal, workDate: "2026-12-01", durationMinutes: 480, content: "Kickoff\n#blocker no VPN" }),
      entry({ project: portal, workDate: "2026-12-14", durationMinutes: 300, content: "- Shipped" }),
      entry({ workDate: "2026-12-14", durationMinutes: 60, content: "Standup" }),
    ];

    expect(reportMarkdown("2026-12-01", "2026-12-31", logs)).toBe(
      [
        "# December 2026",
        "",
        "**Logged:** 14h · **Entries:** 3",
        "",
        "| Project | Hours | Days | Share |",
        "| --- | ---: | ---: | ---: |",
        "| Client Portal | 13h | 2 | 93% |",
        "| General | 1h | 1 | 7% |",
        "| **Total** | **14h** | **2** | **100%** |",
        "",
        "## Blockers",
        "",
        "- Client Portal · Tue, Dec 1: no VPN",
        "",
        "## Client Portal (13h)",
        "",
        "### Tue, Dec 1 · 8h",
        "",
        "Kickoff",
        "",
        "**Blockers**",
        "",
        "- no VPN",
        "",
        "### Mon, Dec 14 · 5h",
        "",
        "- Shipped",
        "",
        "## General (1h)",
        "",
        "### Mon, Dec 14 · 1h",
        "",
        "Standup",
        "",
      ].join("\n"),
    );
  });

  it("adds the year to days when the range spans two years", () => {
    const logs = [entry({ workDate: "2026-12-31", content: "Wrap-up" }), entry({ workDate: "2027-01-04", content: "Kickoff" })];
    const markdown = reportMarkdown("2026-12-21", "2027-01-10", logs);

    expect(markdown).toContain("### Thu, Dec 31, 2026 · 1h");
    expect(markdown).toContain("### Mon, Jan 4, 2027 · 1h");
  });

  it("says so when nothing was logged", () => {
    expect(reportMarkdown("2026-12-01", "2026-12-31", [])).toBe("# December 2026\n\nNothing logged on these days.\n");
  });
});

describe("reportCsv", () => {
  it("writes a row per entry, with plain hours and blockers and notes in their own columns", () => {
    const csv = reportCsv([
      entry({
        project: portal,
        durationMinutes: 330,
        content: '- Fixed login\n- Wrote "docs", tests\n#blocker waiting on keys\n#note demo Friday',
      }),
      entry({ workDate: "2026-12-15", durationMinutes: 0, content: "Standup" }),
    ]);

    expect(csv).toBe(
      `\uFEFF${[
        "Date,Day,Project,Hours,Entry,Blockers,Notes",
        '2026-12-14,Mon,Client Portal,5.5,"• Fixed login\n• Wrote ""docs"", tests",waiting on keys,demo Friday',
        "2026-12-15,Tue,General,0,Standup,,",
      ].join("\r\n")}\r\n`,
    );
  });

  it("keeps spreadsheets from running text as a formula", () => {
    const csv = reportCsv([
      entry({ project: { ...portal, name: "=HYPERLINK(1)" }, content: "@here can you review\n#blocker -5% perf" }),
    ]);

    expect(csv).toContain("2026-12-14,Mon,'=HYPERLINK(1),1,'@here can you review,'-5% perf,\r\n");
  });
});
