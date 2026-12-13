import "server-only";
import { type SQL, sql } from "drizzle-orm";
import { workLogs } from "@/db/schema";

/** Minutes logged across the grouped rows, or only those matching `filter`. */
export function sumLoggedMinutes(filter?: SQL) {
  return filter
    ? sql<number>`coalesce(sum(${workLogs.durationMinutes}) filter (where ${filter}), 0)::int`
    : sql<number>`coalesce(sum(${workLogs.durationMinutes}), 0)::int`;
}
