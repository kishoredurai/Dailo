/** One entry covers a single day, so it can't hold more than 24 hours. */
export const MAX_DURATION_MINUTES = 24 * 60;

/** Formats minutes as "1h 30m", "45m" or "2h". */
export function formatDuration(minutes: number): string {
  if (minutes <= 0) return "0m";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
