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
