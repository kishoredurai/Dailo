import { db } from "@/db";
import { projects, users, workLogs, type NewWorkLog } from "@/db/schema";
import type { CurrentUser } from "@/lib/session";

let sequence = 0;

export async function createUser(overrides: Partial<typeof users.$inferInsert> = {}): Promise<CurrentUser> {
  sequence += 1;
  const [user] = await db
    .insert(users)
    .values({ name: `Test User ${sequence}`, email: `user${sequence}@example.test`, ...overrides })
    .returning();
  return { id: user.id, name: user.name, email: user.email, image: user.image, timezone: user.timezone };
}

export async function createProject(userId: string, overrides: Partial<typeof projects.$inferInsert> = {}) {
  sequence += 1;
  const [project] = await db
    .insert(projects)
    .values({ userId, name: `Project ${sequence}`, ...overrides })
    .returning();
  return project;
}

export async function createWorkLog(userId: string, overrides: Partial<NewWorkLog> = {}) {
  const [log] = await db
    .insert(workLogs)
    .values({
      userId,
      category: overrides.projectId ? "PROJECT" : "GENERAL",
      title: "Did some work",
      durationMinutes: 30,
      workDate: "2026-12-10",
      ...overrides,
    })
    .returning();
  return log;
}
