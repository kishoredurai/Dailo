import { z } from "zod";
import {
  addDays,
  addMonths,
  daysBetween,
  daysFrom,
  formatDateKey,
  formatDayRange,
  isDateKey,
  monthWeekLabel,
  startOfIsoWeek,
  startOfMonth,
} from "@/lib/dates";
import { formatHours } from "@/lib/duration";
import { entrySections } from "@/lib/entry-content";
import { buildTimeMatrix, rollupEntries, timeReportMarkdown } from "@/lib/weekly";
import type { DayLog } from "@/lib/work-logs";

export const REPORT_FORMATS = ["md", "csv"] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

/** The most days one download can cover. */
export const MAX_REPORT_DAYS = 366;

const dateKey = (message: string) => z.string().refine(isDateKey, message);

export const reportRequestSchema = z
  .object({
    from: dateKey("Pick the first day."),
    to: dateKey("Pick the last day."),
    format: z.enum(REPORT_FORMATS, "Pick Markdown or CSV."),
  })
  .refine(({ from, to }) => from <= to, { error: "The first day can't be after the last.", path: ["to"] })
  .refine(({ from, to }) => daysBetween(from, to) < MAX_REPORT_DAYS, {
    error: `A report can cover at most ${MAX_REPORT_DAYS} days.`,
    path: ["to"],
  });

export type ReportRequest = z.infer<typeof reportRequestSchema>;

/** The days from a week's Monday or a month's 1st to its last day. */
export const weekRange = (weekStart: string) => ({ from: weekStart, to: addDays(weekStart, 6) });
export const monthRange = (monthStart: string) => ({ from: monthStart, to: addDays(addMonths(monthStart, 1), -1) });

/** "Week 3 of December · Dec 14 – 20, 2026", "December 2026", or the days it covers. */
export function reportTitle(from: string, to: string): string {
  if (from === startOfIsoWeek(from) && to === addDays(from, 6)) return `${monthWeekLabel(from)} · ${formatDayRange(from, to)}`;
  if (from === startOfMonth(from) && to === monthRange(from).to) return formatDateKey(from, { month: "long", year: "numeric" });
  return formatDayRange(from, to);
}

export function reportFilename({ from, to, format }: ReportRequest): string {
  return `dailo-report-${from === to ? from : `${from}-to-${to}`}.${format}`;
}

export function reportMarkdown(from: string, to: string, entries: readonly DayLog[]): string {
  const matrix = buildTimeMatrix(daysFrom(from, to), rollupEntries(entries));
  return timeReportMarkdown(reportTitle(from, to), matrix, entries, "Nothing logged on these days.");
}

const CSV_COLUMNS = ["Date", "Day", "Project", "Hours", "Entry", "Blockers", "Notes"];
const LIST_BULLET_RE = /^(\s*)[-*+](?=\s)/gm;

/**
 * One row per entry, for spreadsheets. Hours are plain numbers so they add up, and
 * the text keeps its Markdown except for list bullets, which become "•".
 */
export function reportCsv(entries: readonly DayLog[]): string {
  const rows = entries.map((entry) => {
    const { body, blocker, note } = entrySections(entry.content);
    return [
      entry.workDate,
      formatDateKey(entry.workDate, { weekday: "short" }),
      entry.project?.name ?? "General",
      formatHours(entry.durationMinutes),
      body.replace(LIST_BULLET_RE, "$1•"),
      blocker.join("\n"),
      note.join("\n"),
    ];
  });
  // The byte order mark tells Excel the file is UTF-8.
  return `\uFEFF${[CSV_COLUMNS, ...rows].map((row) => row.map(csvField).join(",")).join("\r\n")}\r\n`;
}

/** Quotes a field when it needs it, and keeps spreadsheets from running it as a formula. */
function csvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
