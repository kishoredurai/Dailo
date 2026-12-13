import "server-only";
import { type SQL, sql } from "drizzle-orm";
import { workLogs } from "@/db/schema";

/**
 * Sum of minutes actually worked. TODO items carry estimates, not logged time,
 * so every total in the app (daily, weekly, projects, exports) goes through this.
 */
export function sumLoggedMinutes(filter?: SQL) {
  const where = filter ? sql`${workLogs.status} <> 'TODO' and ${filter}` : sql`${workLogs.status} <> 'TODO'`;
  return sql<number>`coalesce(sum(${workLogs.durationMinutes}) filter (where ${where}), 0)::int`;
}

/** Sum of estimated minutes on TODO items. */
export function sumPlannedMinutes() {
  return sql<number>`coalesce(sum(${workLogs.durationMinutes}) filter (where ${workLogs.status} = 'TODO'), 0)::int`;
}
