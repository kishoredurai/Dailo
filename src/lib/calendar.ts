import { addDays, addMonths, daysBetween, startOfIsoWeek } from "@/lib/dates";
import { buildTimeMatrix, rollupEntries, type TimeMatrix } from "@/lib/weekly";
import type { DayLog } from "@/lib/work-logs";

export type CalendarMonth = {
  monthStart: string;
  /** Mondays of the weeks the month touches, one grid row each. */
  weeks: string[];
  /** Every day on the grid, including the neighbouring months' days that fill its first and last rows. */
  grid: TimeMatrix;
  /** The month's own days, for its totals. */
  month: TimeMatrix;
};

/** First and last day of the Monday-to-Sunday weeks that cover the month starting at `monthStart`. */
export function monthGrid(monthStart: string): { start: string; end: string } {
  const lastDay = addDays(addMonths(monthStart, 1), -1);
  return { start: startOfIsoWeek(monthStart), end: addDays(startOfIsoWeek(lastDay), 6) };
}

export function buildCalendarMonth(monthStart: string, entries: readonly DayLog[]): CalendarMonth {
  const { start, end } = monthGrid(monthStart);
  const days = Array.from({ length: daysBetween(start, end) + 1 }, (_, index) => addDays(start, index));
  const cells = rollupEntries(entries);
  const monthPrefix = monthStart.slice(0, 7);

  return {
    monthStart,
    weeks: days.filter((_, index) => index % 7 === 0),
    grid: buildTimeMatrix(days, cells),
    month: buildTimeMatrix(
      days.filter((day) => day.startsWith(monthPrefix)),
      cells,
    ),
  };
}
