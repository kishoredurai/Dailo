import "server-only";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { projects, workLogs } from "@/db/schema";
import { sumLoggedMinutes } from "@/lib/queries/sql";
import type { DayLog } from "@/lib/work-logs";

export type DayTotal = { workDate: string; loggedMinutes: number; count: number };

const dayLogColumns = {
  id: workLogs.id,
  content: workLogs.content,
  durationMinutes: workLogs.durationMinutes,
  workDate: workLogs.workDate,
  projectId: projects.id,
  projectName: projects.name,
  projectColor: projects.colorHex,
  projectArchived: projects.isArchived,
};

function selectDayLogs(userId: string) {
  return db
    .select(dayLogColumns)
    .from(workLogs)
    .leftJoin(projects, and(eq(projects.id, workLogs.projectId), eq(projects.userId, userId)));
}

type DayLogRow = Awaited<ReturnType<typeof selectDayLogs>>[number];

function toDayLog({ projectId, projectName, projectColor, projectArchived, ...log }: DayLogRow): DayLog {
  return {
    ...log,
    project:
      projectId && projectName && projectColor
        ? { id: projectId, name: projectName, colorHex: projectColor, isArchived: projectArchived ?? false }
        : null,
  };
}

/** Entries dated within [from, to], by day and then in the order they were started. */
export async function listLogsInRange(userId: string, from: string, to: string): Promise<DayLog[]> {
  const rows = await selectDayLogs(userId)
    .where(and(eq(workLogs.userId, userId), gte(workLogs.workDate, from), lte(workLogs.workDate, to)))
    .orderBy(asc(workLogs.workDate), asc(workLogs.createdAt), asc(workLogs.id));
  return rows.map(toDayLog);
}

/** One of the user's entries, or null if they have none with that id. */
export async function findDayLog(userId: string, id: string): Promise<DayLog | null> {
  const [row] = await selectDayLogs(userId).where(and(eq(workLogs.userId, userId), eq(workLogs.id, id)));
  return row ? toDayLog(row) : null;
}

export function listDayLogs(userId: string, date: string): Promise<DayLog[]> {
  return listLogsInRange(userId, date, date);
}

/** Per-day totals for days in [from, to] that have entries. */
export async function listDayTotals(userId: string, from: string, to: string): Promise<DayTotal[]> {
  return db
    .select({
      workDate: workLogs.workDate,
      loggedMinutes: sumLoggedMinutes(),
      count: sql<number>`count(*)::int`,
    })
    .from(workLogs)
    .where(and(eq(workLogs.userId, userId), gte(workLogs.workDate, from), lte(workLogs.workDate, to)))
    .groupBy(workLogs.workDate)
    .orderBy(asc(workLogs.workDate));
}
