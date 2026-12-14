import { formatDateKey, formatWeekRange, monthWeekLabel, weekDays } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { sectionedMarkdown, taggedLines } from "@/lib/entry-content";
import type { DayLog, DayLogProject } from "@/lib/work-logs";

/** Time on one project (or general work) on one day, as the SQL rollup returns it. */
export type WeeklyRollupCell = {
  project: DayLogProject | null;
  workDate: string;
  loggedMinutes: number;
  count: number;
};

export type WeeklyRow = {
  key: string;
  project: DayLogProject | null;
  /** Logged minutes per day, in the matrix's day order. */
  minutesByDay: number[];
  totalMinutes: number;
  entryCount: number;
};

/** Logged time per project across a run of days. */
export type TimeMatrix = {
  days: string[];
  rows: WeeklyRow[];
  dayTotals: number[];
  totalMinutes: number;
  entryCount: number;
};

export type WeeklyMatrix = TimeMatrix & { weekStart: string };

export const rowKey = (project: DayLogProject | null) => project?.id ?? "general";

/** Aggregates entries the same way the SQL rollup does, for callers that already have them. */
export function rollupEntries(entries: readonly DayLog[]): WeeklyRollupCell[] {
  const cells = new Map<string, WeeklyRollupCell>();
  for (const entry of entries) {
    const key = `${rowKey(entry.project)}|${entry.workDate}`;
    const cell = cells.get(key) ?? { project: entry.project, workDate: entry.workDate, loggedMinutes: 0, count: 0 };
    cell.loggedMinutes += entry.durationMinutes;
    cell.count += 1;
    cells.set(key, cell);
  }
  return [...cells.values()];
}

export function buildWeeklyMatrix(weekStart: string, cells: readonly WeeklyRollupCell[]): WeeklyMatrix {
  return { weekStart, ...buildTimeMatrix(weekDays(weekStart), cells) };
}

/** Rows ordered by logged time, with general work last. Cells outside `days` are ignored. */
export function buildTimeMatrix(days: string[], cells: readonly WeeklyRollupCell[]): TimeMatrix {
  const dayIndexes = new Map(days.map((day, index) => [day, index]));
  const rows = new Map<string, WeeklyRow>();

  for (const cell of cells) {
    const dayIndex = dayIndexes.get(cell.workDate);
    if (dayIndex === undefined) continue;
    const key = rowKey(cell.project);
    const row = rows.get(key) ?? {
      key,
      project: cell.project,
      minutesByDay: Array<number>(days.length).fill(0),
      totalMinutes: 0,
      entryCount: 0,
    };
    row.minutesByDay[dayIndex] += cell.loggedMinutes;
    row.totalMinutes += cell.loggedMinutes;
    row.entryCount += cell.count;
    rows.set(key, row);
  }

  const sorted = [...rows.values()].sort((a, b) => {
    if (!a.project !== !b.project) return a.project ? -1 : 1;
    return (
      b.totalMinutes - a.totalMinutes ||
      (a.project?.name ?? "").localeCompare(b.project?.name ?? "", undefined, { sensitivity: "base" })
    );
  });
  const sum = (pick: (row: WeeklyRow) => number) => sorted.reduce((total, row) => total + pick(row), 0);

  return {
    days,
    rows: sorted,
    dayTotals: days.map((_, index) => sum((row) => row.minutesByDay[index])),
    totalMinutes: sum((row) => row.totalMinutes),
    entryCount: sum((row) => row.entryCount),
  };
}

const escapeTableCell = (text: string) => text.replaceAll("|", "\\|");

/** A shareable status report for the week: see timeReportMarkdown. */
export function weeklyMarkdown(matrix: WeeklyMatrix, entries: readonly DayLog[]): string {
  const title = `${monthWeekLabel(matrix.weekStart)} · ${formatWeekRange(matrix.weekStart)}`;
  return timeReportMarkdown(title, matrix, entries, "Nothing logged this week.");
}

/**
 * A shareable status report: time per project (by day for a week or less), the
 * blockers and notes, then each project's entries.
 */
export function timeReportMarkdown(title: string, matrix: TimeMatrix, entries: readonly DayLog[], empty: string): string {
  const lines = [`# ${title}`, ""];

  if (matrix.entryCount === 0) {
    lines.push(empty);
    return `${lines.join("\n")}\n`;
  }

  lines.push(`**Logged:** ${formatDuration(matrix.totalMinutes)} · **Entries:** ${matrix.entryCount}`, "");
  lines.push(...(matrix.days.length <= 7 ? dayTable(matrix) : projectTable(matrix)), "");

  const spansYears = matrix.days[0].slice(0, 4) !== matrix.days[matrix.days.length - 1].slice(0, 4);
  const dayLabel = (workDate: string) =>
    formatDateKey(workDate, { weekday: "short", month: "short", day: "numeric", year: spansYears ? "numeric" : undefined });

  for (const [tag, heading] of [["blocker", "Blockers"], ["note", "Notes"]] as const) {
    const tagged = entries.flatMap((entry) =>
      taggedLines(entry.content, tag).map(
        (line) => `- ${entry.project?.name ?? "General"} · ${dayLabel(entry.workDate)}: ${line}`,
      ),
    );
    if (tagged.length > 0) lines.push(`## ${heading}`, "", ...tagged, "");
  }

  for (const row of matrix.rows) {
    const rowEntries = entries.filter((entry) => rowKey(entry.project) === row.key);
    if (rowEntries.length === 0) continue;
    lines.push(`## ${row.project?.name ?? "General"} (${formatDuration(row.totalMinutes)})`, "");
    for (const entry of rowEntries) {
      const time = entry.durationMinutes ? ` · ${formatDuration(entry.durationMinutes)}` : "";
      lines.push(`### ${dayLabel(entry.workDate)}${time}`, "", sectionedMarkdown(entry.content), "");
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

/** Time per project and day, for a week or less. */
function dayTable(matrix: TimeMatrix): string[] {
  const dayHeaders = matrix.days.map((day) => `${formatDateKey(day, { weekday: "short" })} ${Number(day.slice(8))}`);
  const lines = [`| Project | ${dayHeaders.join(" | ")} | Total |`, `| --- | ${matrix.days.map(() => "---:").join(" | ")} | ---: |`];
  for (const row of matrix.rows) {
    const cells = row.minutesByDay.map((minutes) => (minutes ? formatDuration(minutes) : "–"));
    lines.push(
      `| ${escapeTableCell(row.project?.name ?? "General")} | ${cells.join(" | ")} | **${formatDuration(row.totalMinutes)}** |`,
    );
  }
  const dayTotals = matrix.dayTotals.map((minutes) => (minutes ? `**${formatDuration(minutes)}**` : "–"));
  lines.push(`| **Total** | ${dayTotals.join(" | ")} | **${formatDuration(matrix.totalMinutes)}** |`);
  return lines;
}

/** Time per project, with how many days had some and its share, for longer stretches. */
function projectTable(matrix: TimeMatrix): string[] {
  const share = (minutes: number) =>
    matrix.totalMinutes ? `${Math.round((minutes / matrix.totalMinutes) * 100)}%` : "–";
  const activeDays = (minutesByDay: number[]) => minutesByDay.filter(Boolean).length;
  const lines = ["| Project | Hours | Days | Share |", "| --- | ---: | ---: | ---: |"];
  for (const row of matrix.rows) {
    lines.push(
      `| ${escapeTableCell(row.project?.name ?? "General")} | ${formatDuration(row.totalMinutes)} | ${activeDays(row.minutesByDay)} | ${share(row.totalMinutes)} |`,
    );
  }
  lines.push(
    `| **Total** | **${formatDuration(matrix.totalMinutes)}** | **${activeDays(matrix.dayTotals)}** | **${share(matrix.totalMinutes)}** |`,
  );
  return lines;
}
