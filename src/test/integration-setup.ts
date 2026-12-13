import { sql } from "drizzle-orm";
import { afterAll, beforeEach, vi } from "vitest";
import { testDatabaseUrl } from "@/test/database";
import { signInAs } from "@/test/session";

// Must run before anything imports @/db, which connects with DATABASE_URL.
process.env.DATABASE_URL = testDatabaseUrl();
const { db } = await import("@/db");

// The real module reads Better Auth cookies from the request; tests pick the user directly.
vi.mock("@/lib/session", async () => {
  const { currentTestUser } = await import("@/test/session");
  return { requireUser: async () => currentTestUser(), getSession: async () => null };
});

// refresh() only works inside a real Server Action request.
vi.mock("next/cache", () => ({ refresh: vi.fn(), revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

beforeEach(async () => {
  signInAs(null);
  vi.clearAllMocks();
  await db.execute(
    sql`truncate table users, sessions, accounts, verifications, projects, work_logs, push_subscriptions cascade`,
  );
});

afterAll(async () => {
  await db.$client.end();
  delete (globalThis as { pgClient?: unknown }).pgClient;
});
