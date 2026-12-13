import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { projects, users, workLogs } from "@/db/schema";
import { BACKUP_FORMAT, BACKUP_VERSION, type BackupBundle, type BackupDocument, createBackupBundle } from "@/lib/backup/format";
import { isValidTimeZone, todayKey } from "@/lib/dates";

/** The account's projects and entries; credentials and push devices are left out. */
export async function exportUserData(userId: string, now: Date = new Date()): Promise<BackupDocument> {
  const [[account], projectRows, entryRows] = await Promise.all([
    db
      .select({
        name: users.name,
        email: users.email,
        timezone: users.timezone,
        reminderEnabled: users.reminderEnabled,
        reminderTime: users.reminderTime,
      })
      .from(users)
      .where(eq(users.id, userId)),
    db
      .select({
        id: projects.id,
        name: projects.name,
        colorHex: projects.colorHex,
        isArchived: projects.isArchived,
        createdAt: projects.createdAt,
      })
      .from(projects)
      .where(eq(projects.userId, userId))
      .orderBy(asc(projects.createdAt), asc(projects.id)),
    db
      .select({
        id: workLogs.id,
        projectId: workLogs.projectId,
        title: workLogs.title,
        notes: workLogs.notes,
        status: workLogs.status,
        durationMinutes: workLogs.durationMinutes,
        workDate: workLogs.workDate,
        createdAt: workLogs.createdAt,
      })
      .from(workLogs)
      .where(eq(workLogs.userId, userId))
      .orderBy(asc(workLogs.workDate), asc(workLogs.createdAt), asc(workLogs.id)),
  ]);
  if (!account) throw new Error(`User ${userId} not found`);

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    account,
    projects: projectRows.map((project) => ({ ...project, createdAt: project.createdAt.toISOString() })),
    entries: entryRows.map((entry) => ({ ...entry, createdAt: entry.createdAt.toISOString() })),
  };
}

/** JSON and Markdown for one backup, dated in the user's time zone. */
export async function buildBackupBundle(userId: string, now: Date = new Date()): Promise<BackupBundle> {
  const document = await exportUserData(userId, now);
  const { timezone } = document.account;
  return createBackupBundle(document, todayKey(isValidTimeZone(timezone) ? timezone : "UTC", now));
}
