import { db } from "@/db";
import { projects, pushSubscriptions, users, workLogs, type NewWorkLog } from "@/db/schema";
import { isAdminRole } from "@/lib/roles";
import type { CurrentUser } from "@/lib/session";

let sequence = 0;

export async function createUser(overrides: Partial<typeof users.$inferInsert> = {}): Promise<CurrentUser> {
  sequence += 1;
  const [user] = await db
    .insert(users)
    .values({ name: `Test User ${sequence}`, email: `user${sequence}@example.test`, ...overrides })
    .returning();
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    timezone: user.timezone,
    isAdmin: isAdminRole(user.role),
  };
}

export async function createProject(userId: string, overrides: Partial<typeof projects.$inferInsert> = {}) {
  sequence += 1;
  const [project] = await db
    .insert(projects)
    .values({ userId, name: `Project ${sequence}`, ...overrides })
    .returning();
  return project;
}

export async function createPushSubscription(
  userId: string,
  overrides: Partial<typeof pushSubscriptions.$inferInsert> = {},
) {
  sequence += 1;
  const [subscription] = await db
    .insert(pushSubscriptions)
    .values({
      userId,
      endpoint: `https://fcm.googleapis.com/fcm/send/device-${sequence}`,
      p256dh: `p256dh-${sequence}`,
      auth: `auth-${sequence}`,
      deviceLabel: "Chrome on Android",
      ...overrides,
    })
    .returning();
  return subscription;
}

export async function createWorkLog(userId: string, overrides: Partial<NewWorkLog> = {}) {
  const [log] = await db
    .insert(workLogs)
    .values({
      userId,
      category: overrides.projectId ? "PROJECT" : "GENERAL",
      content: "Did some work",
      durationMinutes: 30,
      workDate: "2026-12-10",
      ...overrides,
    })
    .returning();
  return log;
}
