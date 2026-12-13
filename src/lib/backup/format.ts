import { z } from "zod";
import { addDays, isoWeekKey, startOfIsoWeek } from "@/lib/dates";
import { legacyContent } from "@/lib/entry-content";
import { projectInputSchema } from "@/lib/projects";
import { buildWeeklyMatrix, rollupEntries, weeklyMarkdown } from "@/lib/weekly";
import { type DayLog, entryInputSchema } from "@/lib/work-logs";

export const BACKUP_FORMAT = "dailo-backup";
export const BACKUP_VERSION = 2;

export type BackupProject = { id: string; name: string; colorHex: string; isArchived: boolean; createdAt: string };

export type BackupEntry = {
  id: string;
  projectId: string | null;
  /** Markdown, as written in the entry editor. */
  content: string;
  durationMinutes: number;
  workDate: string;
  createdAt: string;
};

/** The JSON backup: everything needed to restore projects and entries, and nothing secret. */
export type BackupDocument = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  account: { name: string; email: string; timezone: string; reminderEnabled: boolean; reminderTime: string };
  projects: BackupProject[];
  entries: BackupEntry[];
};

/** What every provider uploads: the JSON snapshot plus Markdown reports for last week and this week. */
export type BackupBundle = {
  /** The user's calendar day the backup was taken. */
  date: string;
  json: string;
  reports: { weekKey: string; markdown: string }[];
};

/**
 * Last week's report is rewritten too, so the first backup of a new week still captures
 * whatever was logged at the end of the previous one. `document.entries` must be in day order.
 */
export function createBackupBundle(document: BackupDocument, date: string): BackupBundle {
  const projects = new Map(document.projects.map((project) => [project.id, project]));
  const thisWeek = startOfIsoWeek(date);

  const reports = [addDays(thisWeek, -7), thisWeek].map((weekStart) => {
    const weekEnd = addDays(weekStart, 6);
    const entries = document.entries
      .filter((entry) => entry.workDate >= weekStart && entry.workDate <= weekEnd)
      .map((entry): DayLog => {
        const project = entry.projectId ? projects.get(entry.projectId) : undefined;
        return {
          id: entry.id,
          content: entry.content,
          durationMinutes: entry.durationMinutes,
          workDate: entry.workDate,
          project: project ? { id: project.id, name: project.name, colorHex: project.colorHex, isArchived: project.isArchived } : null,
        };
      });
    return {
      weekKey: isoWeekKey(weekStart),
      markdown: weeklyMarkdown(buildWeeklyMatrix(weekStart, rollupEntries(entries)), entries),
    };
  });

  return { date, json: `${JSON.stringify(document, null, 2)}\n`, reports };
}

const isoDateTime = z.iso.datetime({ offset: true });

const projectsSchema = z
  .array(
    z.object({
      id: z.uuid(),
      name: projectInputSchema.shape.name,
      colorHex: projectInputSchema.shape.colorHex,
      isArchived: z.boolean().default(false),
      createdAt: isoDateTime.optional(),
    }),
  )
  .max(5_000);

const entryMeta = { id: z.uuid(), createdAt: isoDateTime.optional() };

// Version 1 entries had a title and notes instead of Markdown content. The oldest ones also
// carry a `status`, which zod drops: every entry is logged work now.
const legacyEntrySchema = entryInputSchema
  .omit({ content: true })
  .extend({
    ...entryMeta,
    title: z.string().trim().min(1).max(200),
    notes: z.string().trim().max(5000).nullish(),
  })
  .transform(({ title, notes, ...entry }) => ({ ...entry, content: legacyContent(title, notes) }));

const backupDocumentSchema = z.discriminatedUnion("version", [
  z.object({
    format: z.literal(BACKUP_FORMAT),
    version: z.literal(1),
    projects: projectsSchema,
    entries: z.array(legacyEntrySchema).max(100_000),
  }),
  z.object({
    format: z.literal(BACKUP_FORMAT),
    version: z.literal(BACKUP_VERSION),
    projects: projectsSchema,
    entries: z.array(entryInputSchema.extend(entryMeta)).max(100_000),
  }),
]);

export type RestorableBackup = z.output<typeof backupDocumentSchema>;

const SUPPORTED_VERSIONS: unknown[] = [1, BACKUP_VERSION];

const describePath = (path: PropertyKey[]) =>
  path.map((part, index) => (typeof part === "number" ? `[${part}]` : `${index ? "." : ""}${String(part)}`)).join("");

/** Validates an uploaded backup, with a message pointing at the first problem. */
export function parseBackup(text: string): { ok: true; data: RestorableBackup } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }
  const header = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (header.format !== BACKUP_FORMAT) return { ok: false, error: "That file isn't a Dailo backup." };
  if (!SUPPORTED_VERSIONS.includes(header.version)) {
    return { ok: false, error: `Backup version ${String(header.version)} isn't supported.` };
  }

  const parsed = backupDocumentSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `The backup has an invalid value at ${describePath(issue.path)}: ${issue.message}` };
  }
  return { ok: true, data: parsed.data };
}
