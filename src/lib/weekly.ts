import { formatDateKey, formatWeekRange, isoWeekKey, weekDays } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { type DayLog, type DayLogProject, STATUS_LABELS, type TaskStatus } from "@/lib/work-logs";

/** Time on one project (or general work) on one day, as the SQL rollup returns it. */
export type WeeklyRollupCell = {
  project: DayLogProject | null;
  workDate: string;
  loggedMinutes: number;
  plannedMinutes: number;
  count: number;
};

export type WeeklyRow = {
  key: string;
  project: DayLogProject | null;
  /** Logged minutes per day, Monday first. */
  minutesByDay: number[];
  totalMinutes: number;
  plannedMinutes: number;
  entryCount: number;
};

export type WeeklyMatrix = {
  weekStart: string;
  days: string[];
  rows: WeeklyRow[];
  dayTotals: number[];
  totalMinutes: number;
  plannedMinutes: number;
  entryCount: number;
};

const rowKey = (project: DayLogProject | null) => project?.id ?? "general";

/** Aggregates entries the same way the SQL rollup does, for callers that already have them. */
export function rollupEntries(entries: readonly DayLog[]): WeeklyRollupCell[] {
  const cells = new Map<string, WeeklyRollupCell>();
  for (const entry of entries) {
    const key = `${rowKey(entry.project)}|${entry.workDate}`;
    const cell = cells.get(key) ?? {
      project: entry.project,
      workDate: entry.workDate,
      loggedMinutes: 0,
      plannedMinutes: 0,
      count: 0,
    };
    if (entry.status === "TODO") cell.plannedMinutes += entry.durationMinutes;
    else cell.loggedMinutes += entry.durationMinutes;
    cell.count += 1;
    cells.set(key, cell);
  }
  return [...cells.values()];
}

/** Rows ordered by logged time, with general work last. */
export function buildWeeklyMatrix(weekStart: string, cells: readonly WeeklyRollupCell[]): WeeklyMatrix {
  const days = weekDays(weekStart);
  const rows = new Map<string, WeeklyRow>();

  for (const cell of cells) {
    const dayIndex = days.indexOf(cell.workDate);
    if (dayIndex === -1) continue;
    const key = rowKey(cell.project);
    const row = rows.get(key) ?? {
      key,
      project: cell.project,
      minutesByDay: Array<number>(7).fill(0),
      totalMinutes: 0,
      plannedMinutes: 0,
      entryCount: 0,
    };
    row.minutesByDay[dayIndex] += cell.loggedMinutes;
    row.totalMinutes += cell.loggedMinutes;
    row.plannedMinutes += cell.plannedMinutes;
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
    weekStart,
    days,
    rows: sorted,
    dayTotals: days.map((_, index) => sum((row) => row.minutesByDay[index])),
    totalMinutes: sum((row) => row.totalMinutes),
    plannedMinutes: sum((row) => row.plannedMinutes),
    entryCount: sum((row) => row.entryCount),
  };
}

const CHECKBOXES: Record<TaskStatus, string> = { DONE: "[x]", IN_PROGRESS: "[ ]", TODO: "[ ]" };

const escapeTableCell = (text: string) => text.replaceAll("|", "\\|");

/** A shareable status report: a time table per project and day, then each project's entries. */
export function weeklyMarkdown(matrix: WeeklyMatrix, entries: readonly DayLog[]): string {
  const weekKey = isoWeekKey(matrix.weekStart);
  const lines = [`# Week ${Number(weekKey.slice(6))} · ${formatWeekRange(matrix.weekStart)}`, ""];

  if (matrix.entryCount === 0) {
    lines.push("Nothing logged this week.");
    return `${lines.join("\n")}\n`;
  }

  const summary = [`**Logged:** ${formatDuration(matrix.totalMinutes)}`, `**Entries:** ${matrix.entryCount}`];
  if (matrix.plannedMinutes) summary.push(`**Planned:** ${formatDuration(matrix.plannedMinutes)}`);
  lines.push(summary.join(" · "), "");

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

  for (const row of matrix.rows) {
    const rowEntries = entries.filter((entry) => rowKey(entry.project) === row.key);
    if (rowEntries.length === 0) continue;
    lines.push(`## ${row.project?.name ?? "General"} (${formatDuration(row.totalMinutes)})`, "");
    for (const entry of rowEntries) {
      const day = formatDateKey(entry.workDate, { weekday: "short", month: "short", day: "numeric" });
      const details = [
        entry.durationMinutes ? `${entry.status === "TODO" ? "~" : ""}${formatDuration(entry.durationMinutes)}` : null,
        entry.status === "DONE" ? null : STATUS_LABELS[entry.status].toLowerCase(),
      ].filter(Boolean);
      lines.push(`- ${CHECKBOXES[entry.status]} ${day}: ${entry.title}${details.length ? ` (${details.join(", ")})` : ""}`);
      for (const note of entry.notes?.split("\n") ?? []) lines.push(`  > ${note}`);
    }
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}
