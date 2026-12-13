import { z } from "zod";
import { isDateKey } from "@/lib/dates";
import { MAX_DURATION_MINUTES } from "@/lib/duration";
import { countTags, ENTRY_CONTENT_MAX, normalizeContent } from "@/lib/entry-content";

const content = z
  .string()
  .transform(normalizeContent)
  .refine((value) => value.length <= ENTRY_CONTENT_MAX, "This entry is too long. Split it across days or projects.");

const entryFields = {
  projectId: z.uuid().nullable(),
  durationMinutes: z.number().int().min(0).max(MAX_DURATION_MINUTES, "A single entry can't exceed 24 hours."),
  workDate: z
    .string()
    .refine((value) => isDateKey(value) && value >= "2000-01-01" && value <= "2100-12-31", "Pick a valid date."),
};

/** A whole entry, as the editor saves it. */
export const entryInputSchema = z.object({
  content: content.refine((value) => value.length > 0, "Describe what you worked on."),
  ...entryFields,
});

/** More text, more time or both, added to the day's entry for a project. */
export const entryAdditionSchema = z.object({ content, ...entryFields });

export type EntryInput = z.input<typeof entryInputSchema>;
export type EntryAddition = z.input<typeof entryAdditionSchema>;

export type DayLogProject = { id: string; name: string; colorHex: string; isArchived?: boolean };

/** A day's entry for one project (or for general work), as the app shows it. */
export type DayLog = {
  id: string;
  content: string;
  durationMinutes: number;
  workDate: string;
  project: DayLogProject | null;
};

export type DaySummary = { loggedMinutes: number; entryCount: number; blockerCount: number };

export function summarizeLogs(logs: readonly DayLog[]): DaySummary {
  return {
    loggedMinutes: logs.reduce((total, log) => total + log.durationMinutes, 0),
    entryCount: logs.length,
    blockerCount: logs.reduce((total, log) => total + countTags(log.content).blocker, 0),
  };
}

export function groupLogs<T extends DayLog>(logs: readonly T[], keyOf: (log: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const log of logs) {
    const key = keyOf(log);
    const group = groups.get(key);
    if (group) group.push(log);
    else groups.set(key, [log]);
  }
  return groups;
}

/** Projects by name, then general work. */
export function sortDayLogs<T extends DayLog>(logs: readonly T[]): T[] {
  return [...logs].sort((a, b) => {
    if (!a.project || !b.project) return a.project ? -1 : b.project ? 1 : 0;
    return a.project.name.localeCompare(b.project.name, undefined, { sensitivity: "base" });
  });
}
