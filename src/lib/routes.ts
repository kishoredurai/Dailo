import { isoWeekKey } from "@/lib/dates";

/** The current day and week live at bare URLs so they stay bookmarkable. */
export function dayHref(date: string, today: string) {
  return date === today ? "/" : `/?date=${date}`;
}

export function weekHref(weekStart: string, currentWeekStart: string) {
  return weekStart === currentWeekStart ? "/weekly" : `/weekly?week=${isoWeekKey(weekStart)}`;
}

export function monthHref(monthStart: string, currentMonthStart: string) {
  return monthStart === currentMonthStart ? "/calendar" : `/calendar?month=${monthStart.slice(0, 7)}`;
}
