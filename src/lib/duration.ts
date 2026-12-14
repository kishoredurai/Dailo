/** One entry covers a single day, so it can't hold more than 24 hours. */
export const MAX_DURATION_MINUTES = 24 * 60;

/** Minutes as a number of hours, to two decimals at most: "8", "5.5", "0.25". */
export function formatHours(minutes: number): string {
  return String(minutes > 0 ? Math.round((minutes / 60) * 100) / 100 : 0);
}

/** Formats minutes as decimal hours: "8h", "5.5h", "0.25h". */
export function formatDuration(minutes: number): string {
  return `${formatHours(minutes)}h`;
}
