import { sql } from "drizzle-orm";
import { afterAll, beforeEach, vi } from "vitest";
import { testDatabaseUrl } from "@/test/database";
import { signInAs } from "@/test/session";

// Must run before anything imports @/db, which connects with DATABASE_URL.
process.env.DATABASE_URL = testDatabaseUrl();
process.env.ENCRYPTION_SECRET ||= "0123456789abcdef".repeat(4);
process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||= "test-vapid-public-key";
process.env.VAPID_PRIVATE_KEY ||= "test-vapid-private-key";
process.env.VAPID_SUBJECT ||= "mailto:test@example.test";
process.env.AUTH_SECRET ||= "test-auth-secret-".repeat(2);
process.env.APP_URL ||= "http://localhost:3000";
// Not taken from the container's .env, which has the real admin and OAuth apps.
process.env.ADMIN_EMAIL = "admin@example.test";
delete process.env.ADMIN_NAME;
process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
process.env.GITHUB_CLIENT_ID = "test-github-client-id";
process.env.GITHUB_CLIENT_SECRET = "test-github-client-secret";
// Files that test the SSO provider set it up with fakeSsoProvider().
delete process.env.OIDC_ISSUER;
delete process.env.OIDC_CLIENT_ID;
delete process.env.OIDC_CLIENT_SECRET;
delete process.env.OIDC_NAME;
const { db } = await import("@/db");

// The real module reads Better Auth cookies from the request; tests pick the user directly.
vi.mock("@/lib/session", async () => {
  const { currentTestUser, testSession } = await import("@/test/session");
  return {
    requireUser: async () => currentTestUser(),
    getCurrentUser: async () => testSession()?.user ?? null,
    getSession: async () => testSession(),
  };
});

// Code that hands the request's headers to auth.api gets a real session cookie from signInWithSession().
// Cookies that Better Auth sets on the response are dropped.
vi.mock("next/headers", async () => {
  const { testRequestHeaders } = await import("@/test/session");
  return { headers: async () => testRequestHeaders(), cookies: async () => ({ set: () => {} }) };
});

// refresh() only works inside a real Server Action request.
vi.mock("next/cache", () => ({
  refresh: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

// No test may reach a real push service; tests set the outcome per call.
vi.mock("web-push", async (importOriginal) => ({
  ...(await importOriginal<typeof import("web-push")>()),
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(async () => ({ statusCode: 201, body: "", headers: {} })),
}));

beforeEach(async () => {
  signInAs(null);
  vi.clearAllMocks();
  await db.execute(
    sql`truncate table users, user_avatars, sessions, accounts, verifications, projects, work_logs, applied_changes, push_subscriptions, app_settings cascade`,
  );
});

afterAll(async () => {
  await db.$client.end();
  delete (globalThis as { pgClient?: unknown }).pgClient;
});
