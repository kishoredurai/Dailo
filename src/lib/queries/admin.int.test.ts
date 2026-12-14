import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { accounts, sessions, users } from "@/db/schema";
import { getAuth } from "@/lib/auth";
import { listAccounts } from "@/lib/queries/admin";
import { addPasswordLogin } from "@/test/auth";
import * as factories from "@/test/factories";

const week = { start: "2026-12-07", end: "2026-12-13" };

describe("listAccounts", () => {
  it("lists everyone, oldest first, with how much they log but nothing they wrote", async () => {
    const admin = await factories.createUser({ role: "admin" });
    const member = await factories.createUser({ banned: true });
    await addPasswordLogin(member.id, "a long enough password");
    await db.insert(accounts).values({ userId: member.id, providerId: "github", accountId: "gh-1" });
    const project = await factories.createProject(member.id);
    await factories.createWorkLog(member.id, { projectId: project.id, workDate: "2026-12-08", durationMinutes: 90 });
    await factories.createWorkLog(member.id, { workDate: "2026-12-01", durationMinutes: 30, content: "Secret plans" });

    const list = await listAccounts(week);

    expect(list.map((account) => account.id)).toEqual([admin.id, member.id]);
    expect(list[0]).toMatchObject({
      isAdmin: true,
      disabled: false,
      signIn: { hasPassword: false, providers: [] },
      lastActiveAt: null,
      weekMinutes: 0,
      totalMinutes: 0,
      entryCount: 0,
      projectCount: 0,
    });
    expect(list[1]).toMatchObject({
      name: member.name,
      email: member.email,
      isAdmin: false,
      disabled: true,
      signIn: { hasPassword: true, providers: ["github"] },
      weekMinutes: 90,
      totalMinutes: 120,
      entryCount: 2,
      projectCount: 1,
    });
    expect(JSON.stringify(list)).not.toContain("Secret plans");
  });

  it("counts someone as active at their last sign-in or their last new entry, whichever is later", async () => {
    const user = await factories.createUser();
    const log = await factories.createWorkLog(user.id);
    const context = await getAuth().$context;
    const session = await context.internalAdapter.createSession(user.id);

    const later = new Date(Date.now() + 60_000);
    await db.update(sessions).set({ updatedAt: later }).where(eq(sessions.id, session.id));
    expect((await listAccounts(week))[0].lastActiveAt).toBe(later.toISOString());

    const earlier = new Date(log.createdAt.getTime() - 60_000);
    await db.update(sessions).set({ updatedAt: earlier }).where(eq(sessions.id, session.id));
    expect((await listAccounts(week))[0].lastActiveAt).toBe(log.createdAt.toISOString());
  });

  it("shows accounts that were just added and haven't done anything", async () => {
    await factories.createUser();
    await db.update(users).set({ role: "user,admin" });

    expect(await listAccounts(week)).toEqual([expect.objectContaining({ isAdmin: true, lastActiveAt: null, totalMinutes: 0 })]);
  });
});
