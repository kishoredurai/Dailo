import "server-only";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { projects, workLogs } from "@/db/schema";
import { sumLoggedMinutes, sumPlannedMinutes } from "@/lib/queries/sql";
import type { WeeklyRollupCell } from "@/lib/weekly";

/** Minutes per (project, day) in [from, to]; entries without a project roll up as general work. */
export async function weeklyRollup(userId: string, from: string, to: string): Promise<WeeklyRollupCell[]> {
  const rows = await db
    .select({
      projectId: projects.id,
      projectName: projects.name,
      projectColor: projects.colorHex,
      projectArchived: projects.isArchived,
      workDate: workLogs.workDate,
      loggedMinutes: sumLoggedMinutes(),
      plannedMinutes: sumPlannedMinutes(),
      count: sql<number>`count(*)::int`,
    })
    .from(workLogs)
    .leftJoin(projects, and(eq(projects.id, workLogs.projectId), eq(projects.userId, userId)))
    .where(and(eq(workLogs.userId, userId), gte(workLogs.workDate, from), lte(workLogs.workDate, to)))
    .groupBy(projects.id, workLogs.workDate)
    .orderBy(asc(workLogs.workDate));

  return rows.map(({ projectId, projectName, projectColor, projectArchived, ...cell }) => ({
    ...cell,
    project:
      projectId && projectName && projectColor
        ? { id: projectId, name: projectName, colorHex: projectColor, isArchived: projectArchived ?? false }
        : null,
  }));
}
