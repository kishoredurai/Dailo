import "server-only";
import { and, asc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { projects, workLogs } from "@/db/schema";
import { sumLoggedMinutes } from "@/lib/queries/sql";

export type ProjectSummary = { id: string; name: string; colorHex: string };

export type ProjectWithStats = ProjectSummary & {
  isArchived: boolean;
  weekMinutes: number;
  totalMinutes: number;
  logCount: number;
  lastWorkedOn: string | null;
};

export async function listProjectsWithStats(userId: string, weekStart: string): Promise<ProjectWithStats[]> {
  return db
    .select({
      id: projects.id,
      name: projects.name,
      colorHex: projects.colorHex,
      isArchived: projects.isArchived,
      weekMinutes: sumLoggedMinutes(gte(workLogs.workDate, weekStart)),
      totalMinutes: sumLoggedMinutes(),
      logCount: sql<number>`count(${workLogs.id})::int`,
      lastWorkedOn: sql<string | null>`(max(${workLogs.workDate}) filter (where ${workLogs.status} <> 'TODO'))::text`,
    })
    .from(projects)
    .leftJoin(workLogs, and(eq(workLogs.projectId, projects.id), eq(workLogs.userId, userId)))
    .where(eq(projects.userId, userId))
    .groupBy(projects.id)
    .orderBy(asc(sql`lower(${projects.name})`));
}

export async function listActiveProjects(userId: string): Promise<ProjectSummary[]> {
  return db
    .select({ id: projects.id, name: projects.name, colorHex: projects.colorHex })
    .from(projects)
    .where(and(eq(projects.userId, userId), eq(projects.isArchived, false)))
    .orderBy(asc(sql`lower(${projects.name})`));
}
