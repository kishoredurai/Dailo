import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { sessions, users, workLogs } from "@/db/schema";
import { syncAdminAccount } from "@/lib/admin-account";
import { getAuth } from "@/lib/auth";
import { getSignInMethods } from "@/lib/queries/account";
import { signInWithGoogle } from "@/test/auth";
import * as factories from "@/test/factories";

// ADMIN_EMAIL in the integration test setup.
const EMAIL = "admin@example.test";

async function people() {
  return db.select({ email: users.email, role: users.role, banned: users.banned }).from(users).orderBy(users.email);
}

async function userRow(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  return user;
}

const adminConfig = (email = EMAIL) => ({ email, name: "Kishore" });

describe("syncAdminAccount", () => {
  it("creates the admin on a fresh setup, who signs in with that email's Google account", async () => {
    const sync = await syncAdminAccount(adminConfig());

    expect(sync).toEqual({ userId: sync.userId, created: true, movedFrom: null, demoted: [] });
    expect(await userRow(sync.userId)).toMatchObject({ email: EMAIL, name: "Kishore", role: "admin", emailVerified: true });
    expect((await signInWithGoogle(EMAIL)).data?.user.id).toBe(sync.userId);
  });

  it("changes nothing when it runs again", async () => {
    const { userId } = await syncAdminAccount(adminConfig());
    await signInWithGoogle(EMAIL);

    expect(await syncAdminAccount(adminConfig())).toEqual({ userId, created: false, movedFrom: null, demoted: [] });
    expect(await people()).toEqual([{ email: EMAIL, role: "admin", banned: false }]);
    expect(await getSignInMethods(userId)).toEqual({ providers: ["google"] });
  });

  it("makes an existing account with that email the admin: enabled, and able to join Google to it", async () => {
    const existing = await factories.createUser({ email: EMAIL, banned: true, banReason: "Testing", emailVerified: false });

    expect(await syncAdminAccount(adminConfig())).toEqual({ userId: existing.id, created: false, movedFrom: null, demoted: [] });
    expect(await userRow(existing.id)).toMatchObject({
      name: existing.name,
      role: "admin",
      banned: false,
      banReason: null,
      emailVerified: true,
    });
    expect((await signInWithGoogle(EMAIL)).data?.user.id).toBe(existing.id);
  });

  it("leaves no other admin", async () => {
    await factories.createUser({ email: "one@example.test", role: "admin" });
    await factories.createUser({ email: "two@example.test", role: "admin" });

    const sync = await syncAdminAccount(adminConfig());
    expect(sync).toMatchObject({ created: true, movedFrom: null });
    expect([...sync.demoted].sort()).toEqual(["one@example.test", "two@example.test"]);
    expect(await people()).toEqual([
      { email: EMAIL, role: "admin", banned: false },
      { email: "one@example.test", role: "user", banned: false },
      { email: "two@example.test", role: "user", banned: false },
    ]);
  });

  it("moves the admin account and its entries to a new ADMIN_EMAIL, whose Google account takes over", async () => {
    const { userId } = await syncAdminAccount(adminConfig("old@example.test"));
    await factories.createWorkLog(userId);
    await signInWithGoogle("old@example.test");
    await (await getAuth().$context).internalAdapter.createSession(userId);

    expect(await syncAdminAccount(adminConfig())).toEqual({ userId, created: false, movedFrom: "old@example.test", demoted: [] });
    expect(await people()).toEqual([{ email: EMAIL, role: "admin", banned: false }]);
    expect(await db.select({ id: workLogs.id }).from(workLogs).where(eq(workLogs.userId, userId))).toHaveLength(1);

    // The old email's Google account and sessions no longer get in.
    expect(await getSignInMethods(userId)).toEqual({ providers: [] });
    expect(await db.select().from(sessions).where(eq(sessions.userId, userId))).toEqual([]);
    expect((await signInWithGoogle("old@example.test")).data?.user.id).not.toBe(userId);
    expect((await signInWithGoogle(EMAIL)).data?.user.id).toBe(userId);
  });

  it("makes someone who already has the new ADMIN_EMAIL the admin instead, and the old admin keeps signing in", async () => {
    const { userId } = await syncAdminAccount(adminConfig());
    await signInWithGoogle(EMAIL);
    const member = await factories.createUser({ email: "member@example.test" });

    expect(await syncAdminAccount(adminConfig("member@example.test"))).toEqual({
      userId: member.id,
      created: false,
      movedFrom: null,
      demoted: [EMAIL],
    });
    expect(await getSignInMethods(userId)).toEqual({ providers: ["google"] });
  });
});
