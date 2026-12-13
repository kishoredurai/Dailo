import { formatDateKey, formatWeekRange, isoWeekKey, weekDays } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { taggedLines } from "@/lib/entry-content";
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

/** A shareable status report: a time table per project and day, then each project's entries. */
export function weeklyMarkdown(matrix: WeeklyMatrix, entries: readonly DayLog[]): string {
  const weekKey = isoWeekKey(matrix.weekStart);
  const lines = [`# Week ${Number(weekKey.slice(6))} · ${formatWeekRange(matrix.weekStart)}`, ""];

  if (matrix.entryCount === 0) {
    lines.push("Nothing logged this week.");
    return `${lines.join("\n")}\n`;
  }

  lines.push(`**Logged:** ${formatDuration(matrix.totalMinutes)} · **Entries:** ${matrix.entryCount}`, "");

  const dayHeaders = matrix.days.map((day) => `${formatDateKey(day, { weekday: "short" })} ${Number(day.slice(8))}`);
  lines.push(`| Project | ${dayHeaders.join(" | ")} | Total |`);
  lines.push(`| --- | ${matrix.days.map(() => "---:").join(" | ")} | ---: |`);
  for (const row of matrix.rows) {
    const cells = row.minutesByDay.map((minutes) => (minutes ? formatDuration(minutes) : "–"));
    lines.push(
      `| ${escapeTableCell(row.project?.name ?? "General")} | ${cells.join(" | ")} | **${formatDuration(row.totalMinutes)}** |`,
    );
  }
  const dayTotals = matrix.dayTotals.map((minutes) => (minutes ? `**${formatDuration(minutes)}**` : "–"));
  lines.push(`| **Total** | ${dayTotals.join(" | ")} | **${formatDuration(matrix.totalMinutes)}** |`, "");

  const dayLabel = (workDate: string) => formatDateKey(workDate, { weekday: "short", month: "short", day: "numeric" });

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
      lines.push(`### ${dayLabel(entry.workDate)}${time}`, "", entry.content, "");
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}
