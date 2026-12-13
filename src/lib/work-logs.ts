import { z } from "zod";
import { isDateKey } from "@/lib/dates";

export const TASK_STATUSES = ["TODO", "IN_PROGRESS", "DONE"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: "To do",
  IN_PROGRESS: "In progress",
  DONE: "Done",
};

export const MAX_DURATION_MINUTES = 24 * 60;
export const WORK_LOG_TITLE_MAX = 200;

export const workLogInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Describe what you worked on.")
    .max(WORK_LOG_TITLE_MAX, `Keep it under ${WORK_LOG_TITLE_MAX} characters.`),
  notes: z
    .string()
    .trim()
    .max(5000, "Notes are limited to 5,000 characters.")
    .nullish()
    .transform((notes) => notes || null),
  projectId: z.uuid().nullable(),
  status: z.enum(TASK_STATUSES),
  durationMinutes: z.number().int().min(0).max(MAX_DURATION_MINUTES, "A single entry can't exceed 24 hours."),
  workDate: z
    .string()
    .refine((value) => isDateKey(value) && value >= "2000-01-01" && value <= "2100-12-31", "Pick a valid date."),
});

export type WorkLogInput = z.input<typeof workLogInputSchema>;

export type DayLogProject = { id: string; name: string; colorHex: string; isArchived?: boolean };

/** One entry as the daily view shows it. */
export type DayLog = {
  id: string;
  title: string;
  notes: string | null;
  status: TaskStatus;
  durationMinutes: number;
  workDate: string;
  project: DayLogProject | null;
};

export type DayLogGroup = { key: string; project: DayLogProject | null; logs: DayLog[]; loggedMinutes: number };

export type DaySummary = { loggedMinutes: number; plannedMinutes: number; doneCount: number; total: number };

/** TODO entries carry an estimate, not time spent, so only other statuses count as logged. */
export function summarizeLogs(logs: readonly DayLog[]): DaySummary {
  const summary: DaySummary = { loggedMinutes: 0, plannedMinutes: 0, doneCount: 0, total: logs.length };
  for (const log of logs) {
    if (log.status === "TODO") summary.plannedMinutes += log.durationMinutes;
    else summary.loggedMinutes += log.durationMinutes;
    if (log.status === "DONE") summary.doneCount += 1;
  }
  return summary;
}

/** Project groups sorted by name, then general work; entries keep their order within a group. */
export function groupDayLogs(logs: readonly DayLog[]): DayLogGroup[] {
  const groups = new Map<string, DayLogGroup>();
  for (const log of logs) {
    const key = log.project?.id ?? "general";
    const group = groups.get(key) ?? { key, project: log.project, logs: [], loggedMinutes: 0 };
    group.logs.push(log);
    if (log.status !== "TODO") group.loggedMinutes += log.durationMinutes;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => {
    if (!a.project || !b.project) return a.project ? -1 : b.project ? 1 : 0;
    return a.project.name.localeCompare(b.project.name, undefined, { sensitivity: "base" });
  });
}

/** The checkbox toggles between done and not started. */
export function toggledStatus(status: TaskStatus): TaskStatus {
  return status === "DONE" ? "TODO" : "DONE";
}
