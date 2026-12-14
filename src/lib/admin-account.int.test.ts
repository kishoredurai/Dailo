import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { accounts, users, workLogs } from "@/db/schema";
import { syncAdminAccount } from "@/lib/admin-account";
import { getAuth } from "@/lib/auth";
import { PASSWORD_ADMIN_ONLY } from "@/lib/auth-errors";
import { getSignInMethods } from "@/lib/queries/account";
import { addPasswordLogin, passwordMatches, signInWithGoogle } from "@/test/auth";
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

function signInWithPassword(email: string, password: string) {
  return getAuth().api.signInEmail({ body: { email, password } });
}

async function adminConfig(password: string | null = "admin password", email = EMAIL) {
  return { email, name: "Kishore", passwordHash: password && (await hashPassword(password)) };
}

describe("syncAdminAccount", () => {
  it("creates the admin on a fresh setup, who signs in with the password from .env", async () => {
    const sync = await syncAdminAccount(await adminConfig());

    expect(sync).toMatchObject({ created: true, movedFrom: null, passwordSet: true, demoted: [] });
    expect(await userRow(sync.userId)).toMatchObject({ email: EMAIL, name: "Kishore", role: "admin", emailVerified: true });
    await expect(signInWithPassword(EMAIL, "admin password")).resolves.toMatchObject({ user: { id: sync.userId } });
  });

  it("changes nothing when it runs again", async () => {
    const config = await adminConfig();
    const { userId } = await syncAdminAccount(config);

    expect(await syncAdminAccount(config)).toEqual({ userId, created: false, movedFrom: null, passwordSet: false, demoted: [] });
    expect(await people()).toEqual([{ email: EMAIL, role: "admin", banned: false }]);
  });

  it("puts the .env password back when it was changed some other way", async () => {
    const config = await adminConfig();
    const { userId } = await syncAdminAccount(config);
    await db.update(accounts).set({ password: await hashPassword("changed elsewhere") }).where(eq(accounts.userId, userId));

    expect(await syncAdminAccount(config)).toMatchObject({ passwordSet: true });
    expect(await passwordMatches(userId, "admin password")).toBe(true);
  });

  it("makes an existing account with that email the admin: enabled, and able to join Google to it", async () => {
    const existing = await factories.createUser({ email: EMAIL, banned: true, banReason: "Testing", emailVerified: false });

    expect(await syncAdminAccount(await adminConfig(null))).toEqual({
      userId: existing.id,
      created: false,
      movedFrom: null,
      passwordSet: false,
      demoted: [],
    });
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

    const sync = await syncAdminAccount(await adminConfig());
    expect(sync).toMatchObject({ created: true, movedFrom: null });
    expect([...sync.demoted].sort()).toEqual(["one@example.test", "two@example.test"]);
    expect(await people()).toEqual([
      { email: EMAIL, role: "admin", banned: false },
      { email: "one@example.test", role: "user", banned: false },
      { email: "two@example.test", role: "user", banned: false },
    ]);
  });

  it("moves the admin account and its entries to a new ADMIN_EMAIL, unless someone already has that email", async () => {
    const { userId } = await syncAdminAccount(await adminConfig("admin password", "old@example.test"));
    await factories.createWorkLog(userId);

    expect(await syncAdminAccount(await adminConfig())).toMatchObject({ userId, created: false, movedFrom: "old@example.test" });
    expect(await people()).toEqual([{ email: EMAIL, role: "admin", banned: false }]);
    expect(await db.select({ id: workLogs.id }).from(workLogs).where(eq(workLogs.userId, userId))).toHaveLength(1);
    await expect(signInWithPassword(EMAIL, "admin password")).resolves.toMatchObject({ user: { id: userId } });

    const member = await factories.createUser({ email: "member@example.test" });
    expect(await syncAdminAccount(await adminConfig("admin password", "member@example.test"))).toMatchObject({
      userId: member.id,
      movedFrom: null,
      demoted: [EMAIL],
    });
  });

  it("gives the admin no password without ADMIN_PASSWORD_HASH, and keeps one they already have", async () => {
    const { userId } = await syncAdminAccount(await adminConfig(null));
    expect(await getSignInMethods(userId)).toEqual({ hasPassword: false, providers: [] });

    await addPasswordLogin(userId, "set before");
    await syncAdminAccount(await adminConfig(null));
    expect(await passwordMatches(userId, "set before")).toBe(true);
  });
});

describe("signing in with a password", () => {
  it("only works for ADMIN_EMAIL, so a former admin or an older account continues with Google", async () => {
    const { userId } = await syncAdminAccount(await adminConfig());
    const former = await factories.createUser({ email: "former@example.test" });
    await addPasswordLogin(former.id, "former password");

    await expect(signInWithPassword("Admin@Example.test", "admin password")).resolves.toMatchObject({ user: { id: userId } });
    await expect(signInWithPassword("former@example.test", "former password")).rejects.toMatchObject({ body: PASSWORD_ADMIN_ONLY });
  });
});
