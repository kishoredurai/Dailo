import "server-only";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { projects, workLogs } from "@/db/schema";
import { sumLoggedMinutes } from "@/lib/queries/sql";
import type { DayLog } from "@/lib/work-logs";

export type DayTotal = { workDate: string; loggedMinutes: number; plannedMinutes: number; count: number };

/** A day's entries in the order they were added. */
export async function listDayLogs(userId: string, date: string): Promise<DayLog[]> {
  const rows = await db
    .select({
      id: workLogs.id,
      title: workLogs.title,
      notes: workLogs.notes,
      status: workLogs.status,
      durationMinutes: workLogs.durationMinutes,
      workDate: workLogs.workDate,
      projectId: projects.id,
      projectName: projects.name,
      projectColor: projects.colorHex,
      projectArchived: projects.isArchived,
    })
    .from(workLogs)
    .leftJoin(projects, and(eq(projects.id, workLogs.projectId), eq(projects.userId, userId)))
    .where(and(eq(workLogs.userId, userId), eq(workLogs.workDate, date)))
    .orderBy(asc(workLogs.createdAt), asc(workLogs.id));

  return rows.map(({ projectId, projectName, projectColor, projectArchived, ...log }) => ({
    ...log,
    project:
      projectId && projectName && projectColor
        ? { id: projectId, name: projectName, colorHex: projectColor, isArchived: projectArchived ?? false }
        : null,
  }));
}

/** Per-day totals for days in [from, to] that have entries. */
export async function listDayTotals(userId: string, from: string, to: string): Promise<DayTotal[]> {
  return db
    .select({
      workDate: workLogs.workDate,
      loggedMinutes: sumLoggedMinutes(),
      plannedMinutes: sql<number>`coalesce(sum(${workLogs.durationMinutes}) filter (where ${workLogs.status} = 'TODO'), 0)::int`,
      count: sql<number>`count(*)::int`,
    })
    .from(workLogs)
    .where(and(eq(workLogs.userId, userId), gte(workLogs.workDate, from), lte(workLogs.workDate, to)))
    .groupBy(workLogs.workDate)
    .orderBy(asc(workLogs.workDate));
}
