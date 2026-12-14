import "server-only";
import { asc, between, eq, max, sql } from "drizzle-orm";
import { db } from "@/db";
import { projects, sessions, users, workLogs } from "@/db/schema";
import { listSignInMethods, type SignInMethods } from "@/lib/queries/account";
import { sumLoggedMinutes } from "@/lib/queries/sql";
import { isAdminRole } from "@/lib/roles";

/** What admins see about an account: who it is and how much they log, never what. */
export type ManagedAccount = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  isAdmin: boolean;
  disabled: boolean;
  signIn: SignInMethods;
  joinedAt: string;
  /** The later of their last session refresh and their last new entry. */
  lastActiveAt: string | null;
  weekMinutes: number;
  totalMinutes: number;
  entryCount: number;
  projectCount: number;
};

const latest = (...dates: (Date | null)[]) =>
  dates.reduce<Date | null>((best, date) => (date && (!best || date > best) ? date : best), null);

export async function listAccounts(week: { start: string; end: string }): Promise<ManagedAccount[]> {
  const usage = db
    .select({
      userId: workLogs.userId,
      weekMinutes: sumLoggedMinutes(between(workLogs.workDate, week.start, week.end)).as("week_minutes"),
      totalMinutes: sumLoggedMinutes().as("total_minutes"),
      entryCount: sql<number>`count(*)::int`.as("entry_count"),
      lastEntryAt: max(workLogs.createdAt).as("last_entry_at"),
    })
    .from(workLogs)
    .groupBy(workLogs.userId)
    .as("usage");
  const seen = db
    .select({ userId: sessions.userId, lastSeenAt: max(sessions.updatedAt).as("last_seen_at") })
    .from(sessions)
    .groupBy(sessions.userId)
    .as("seen");
  const owned = db
    .select({ userId: projects.userId, projectCount: sql<number>`count(*)::int`.as("project_count") })
    .from(projects)
    .groupBy(projects.userId)
    .as("owned");

  const [rows, signIn] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        image: users.image,
        role: users.role,
        banned: users.banned,
        createdAt: users.createdAt,
        weekMinutes: usage.weekMinutes,
        totalMinutes: usage.totalMinutes,
        entryCount: usage.entryCount,
        lastEntryAt: usage.lastEntryAt,
        lastSeenAt: seen.lastSeenAt,
        projectCount: owned.projectCount,
      })
      .from(users)
      .leftJoin(usage, eq(usage.userId, users.id))
      .leftJoin(seen, eq(seen.userId, users.id))
      .leftJoin(owned, eq(owned.userId, users.id))
      .orderBy(asc(users.createdAt), asc(users.id)),
    listSignInMethods(),
  ]);

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    image: row.image,
    isAdmin: isAdminRole(row.role),
    disabled: row.banned,
    signIn: signIn.get(row.id) ?? { hasPassword: false, providers: [] },
    joinedAt: row.createdAt.toISOString(),
    lastActiveAt: latest(row.lastSeenAt, row.lastEntryAt)?.toISOString() ?? null,
    weekMinutes: row.weekMinutes ?? 0,
    totalMinutes: row.totalMinutes ?? 0,
    entryCount: row.entryCount ?? 0,
    projectCount: row.projectCount ?? 0,
  }));
}
