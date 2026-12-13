import { describe, expect, it } from "vitest";
import { buildCalendarMonth, monthGrid } from "@/lib/calendar";
import type { DayLog } from "@/lib/work-logs";

const portal = { id: "p1", name: "Client Portal", colorHex: "#8b5cf6" };
const tools = { id: "p2", name: "Internal Tools", colorHex: "#10b981" };

let sequence = 0;
function entry(overrides: Partial<DayLog>): DayLog {
  sequence += 1;
  return { id: `log-${sequence}`, content: `Entry ${sequence}`, durationMinutes: 30, workDate: "2026-12-07", project: null, ...overrides };
}

describe("monthGrid", () => {
  it("covers whole Monday-to-Sunday weeks", () => {
    expect(monthGrid("2026-12-01")).toEqual({ start: "2026-11-30", end: "2027-01-03" });
    // February 2027 starts on a Monday and ends on a Sunday: exactly four rows.
    expect(monthGrid("2027-02-01")).toEqual({ start: "2027-02-01", end: "2027-02-28" });
  });
});

describe("buildCalendarMonth", () => {
  const entries = [
    entry({ project: portal, durationMinutes: 150, workDate: "2026-12-07" }),
    entry({ project: portal, durationMinutes: 90, workDate: "2026-12-11" }),
    entry({ durationMinutes: 15, workDate: "2026-12-11" }),
    entry({ project: tools, durationMinutes: 45, workDate: "2026-12-12" }),
    // On the grid, but in the neighbouring months.
    entry({ project: tools, durationMinutes: 240, workDate: "2026-11-30" }),
    entry({ project: portal, durationMinutes: 60, workDate: "2027-01-02" }),
  ];
  const calendar = buildCalendarMonth("2026-12-01", entries);

  it("lays the grid out in weeks", () => {
    expect(calendar.weeks).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(calendar.grid.days).toHaveLength(35);
    expect(calendar.month.days).toHaveLength(31);
    expect(calendar.month.days[0]).toBe("2026-12-01");
  });

  it("totals only the month's own days", () => {
    expect(calendar.month.totalMinutes).toBe(300);
    expect(calendar.month.entryCount).toBe(4);
    expect(calendar.month.rows.map((row) => [row.project?.name ?? "General", row.totalMinutes])).toEqual([
      ["Client Portal", 240],
      ["Internal Tools", 45],
      ["General", 15],
    ]);
  });

  it("keeps neighbouring days' time on the grid", () => {
    const day = (date: string) => calendar.grid.dayTotals[calendar.grid.days.indexOf(date)];
    expect(day("2026-11-30")).toBe(240);
    expect(day("2026-12-11")).toBe(105);
    expect(day("2027-01-02")).toBe(60);
    expect(calendar.grid.totalMinutes).toBe(600);
  });
});
