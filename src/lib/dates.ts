/**
 * Calendar helpers. Days are passed around as 'YYYY-MM-DD' strings ("date keys")
 * and all arithmetic happens in UTC, so results never depend on the server's or
 * the browser's own time zone.
 */

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

const DAY_MS = 86_400_000;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEK_KEY_RE = /^(\d{4})-W(\d{2})$/;
const MONTH_KEY_RE = /^\d{4}-(\d{2})$/;

/** ICU still reports these zones by their pre-rename IANA names. */
const RENAMED_ZONES: Record<string, string> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Catamarca": "America/Argentina/Catamarca",
  "America/Coral_Harbour": "America/Atikokan",
  "America/Cordoba": "America/Argentina/Cordoba",
  "America/Godthab": "America/Nuuk",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Jujuy": "America/Argentina/Jujuy",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Mendoza": "America/Argentina/Mendoza",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};

export function isValidTimeZone(timeZone: string): boolean {
  return canonicalTimeZone(timeZone) !== null;
}

/**
 * Resolves aliases ('Asia/Calcutta', 'Etc/UTC') to one current IANA name so the
 * same zone is always stored and compared the same way, whichever browser sent it.
 */
export function canonicalTimeZone(timeZone: string): string | null {
  try {
    const resolved = new Intl.DateTimeFormat("en-US", { timeZone }).resolvedOptions().timeZone;
    return RENAMED_ZONES[resolved] ?? resolved;
  } catch {
    return null;
  }
}

function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "00";
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

/** The user's current calendar day as a date key. */
export function todayKey(timeZone: string, now: Date = new Date()): string {
  const { year, month, day } = zonedParts(now, timeZone);
  return `${year}-${month}-${day}`;
}

/** The user's current wall-clock time as 'HH:MM' (24h). */
export function localTimeHHMM(timeZone: string, now: Date = new Date()): string {
  const { hour, minute } = zonedParts(now, timeZone);
  return `${hour}:${minute}`;
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_KEY_RE.test(value)) return false;
  const date = parseDateKey(value);
  return !Number.isNaN(date.getTime()) && toDateKey(date) === value;
}

export function parseDateKey(key: string): Date {
  return new Date(`${key}T00:00:00Z`);
}

export function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(key: string, days: number): string {
  return toDateKey(new Date(parseDateKey(key).getTime() + days * DAY_MS));
}

/** Monday of the ISO week containing `key`. */
export function startOfIsoWeek(key: string): string {
  const dayOfWeek = (parseDateKey(key).getUTCDay() + 6) % 7;
  return addDays(key, -dayOfWeek);
}

export function weekDays(weekStart: string): string[] {
  return daysFrom(weekStart, addDays(weekStart, 6));
}

/** Every day from `from` to `to`, both included. */
export function daysFrom(from: string, to: string): string[] {
  return Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));
}

function isoWeekOneMonday(isoYear: number): number {
  const jan4 = Date.UTC(isoYear, 0, 4);
  const jan4DayOfWeek = (new Date(jan4).getUTCDay() + 6) % 7;
  return jan4 - jan4DayOfWeek * DAY_MS;
}

/** ISO 8601 week key such as '2026-W50'. */
export function isoWeekKey(key: string): string {
  const date = parseDateKey(key);
  const dayOfWeek = (date.getUTCDay() + 6) % 7;
  // The ISO week-numbering year is the year of the week's Thursday.
  const thursday = date.getTime() + (3 - dayOfWeek) * DAY_MS;
  const isoYear = new Date(thursday).getUTCFullYear();
  const week = Math.floor((thursday - isoWeekOneMonday(isoYear)) / (7 * DAY_MS)) + 1;
  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}

/** Monday date key of an ISO week key, or null if the key is malformed. */
export function parseIsoWeekKey(weekKey: string): string | null {
  const match = WEEK_KEY_RE.exec(weekKey);
  if (!match) return null;
  const [, year, week] = match.map(Number);
  if (week < 1 || week > 53) return null;
  const monday = toDateKey(new Date(isoWeekOneMonday(year) + (week - 1) * 7 * DAY_MS));
  return isoWeekKey(monday) === weekKey ? monday : null;
}

/** First day of the month containing `key`. */
export function startOfMonth(key: string): string {
  return `${key.slice(0, 7)}-01`;
}

/**
 * Weeks counted from 1 in each month, as a month calendar shows them: the week
 * holding the 1st is Week 1. A week that runs into the next month holds that
 * month's 1st, so it's Week 1 of the later month.
 */
export function monthWeek(weekStart: string): { monthStart: string; week: number } {
  const monthStart = startOfMonth(addDays(weekStart, 6));
  return { monthStart, week: daysBetween(startOfIsoWeek(monthStart), weekStart) / 7 + 1 };
}

/** "Week 3 of December". */
export function monthWeekLabel(weekStart: string): string {
  const { monthStart, week } = monthWeek(weekStart);
  return `Week ${week} of ${formatDateKey(monthStart, { month: "long" })}`;
}

/** First day of the month `months` away from the one containing `key`. */
export function addMonths(key: string, months: number): string {
  const date = parseDateKey(key);
  return toDateKey(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1)));
}

/** First day of a month key such as '2026-12', or null if the key is malformed. */
export function parseMonthKey(monthKey: string): string | null {
  const match = MONTH_KEY_RE.exec(monthKey);
  if (!match) return null;
  const month = Number(match[1]);
  return month >= 1 && month <= 12 ? `${monthKey}-01` : null;
}

export function formatDateKey(key: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(parseDateKey(key));
}

/** "Sun, Dec 13, 8:30 PM" in the given zone, so server and browser render the same text. */
export function formatTimestamp(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** "Dec 7 – 13, 2026", "Nov 30 – Dec 6, 2026" or "Dec 28, 2026 – Jan 3, 2027". */
export function formatWeekRange(weekStart: string): string {
  return formatDayRange(weekStart, addDays(weekStart, 6));
}

/** Like formatWeekRange for any run of days; a single day is "Dec 14, 2026". */
export function formatDayRange(from: string, to: string): string {
  const day = (key: string) => Number(key.slice(8));
  const month = (key: string) => formatDateKey(key, { month: "short" });
  const [startYear, endYear] = [from.slice(0, 4), to.slice(0, 4)];

  if (from === to) return `${month(from)} ${day(from)}, ${startYear}`;
  if (startYear !== endYear) {
    return `${month(from)} ${day(from)}, ${startYear} – ${month(to)} ${day(to)}, ${endYear}`;
  }
  if (from.slice(5, 7) !== to.slice(5, 7)) {
    return `${month(from)} ${day(from)} – ${month(to)} ${day(to)}, ${endYear}`;
  }
  return `${month(from)} ${day(from)} – ${day(to)}, ${endYear}`;
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseDateKey(to).getTime() - parseDateKey(from).getTime()) / DAY_MS);
}

export function dayDistanceLabel(key: string, today: string): string {
  const days = daysBetween(today, key);
  if (days === 0) return "Today";
  if (days === -1) return "Yesterday";
  if (days === 1) return "Tomorrow";
  return days < 0 ? `${-days} days ago` : `In ${days} days`;
}

export function weekDistanceLabel(weekStart: string, currentWeekStart: string): string {
  const weeks = Math.round(daysBetween(currentWeekStart, weekStart) / 7);
  if (weeks === 0) return "This week";
  if (weeks === -1) return "Last week";
  if (weeks === 1) return "Next week";
  return weeks < 0 ? `${-weeks} weeks ago` : `In ${weeks} weeks`;
}

export function monthDistanceLabel(monthStart: string, currentMonthStart: string): string {
  const index = (key: string) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7));
  const months = index(monthStart) - index(currentMonthStart);
  if (months === 0) return "This month";
  if (months === -1) return "Last month";
  if (months === 1) return "Next month";
  return months < 0 ? `${-months} months ago` : `In ${months} months`;
}

export function relativeDayLabel(key: string, today: string): string {
  if (key === today) return "Today";
  if (key === addDays(today, -1)) return "Yesterday";
  if (key === addDays(today, 1)) return "Tomorrow";
  return formatDateKey(key, { weekday: "short", month: "short", day: "numeric" });
}

export function greetingFor(hhmm: string): string {
  const hour = Number(hhmm.slice(0, 2));
  if (hour < 5) return "Working late";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
