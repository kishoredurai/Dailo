import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { accounts, appSettings, projects, sessions, users, workLogs } from "@/db/schema";
import {
  addAccount,
  deleteAccount,
  resetAccountPassword,
  setAccountDisabled,
  setAccountRole,
  setSignupsOpen,
  signOutAccount,
  updateAccountDetails,
} from "@/lib/actions/admin";
import { getAuth } from "@/lib/auth";
import { getSignInMethods } from "@/lib/queries/account";
import { signupsOpen } from "@/lib/signups";
import { addPasswordLogin, passwordMatches, signInWithSession } from "@/test/auth";
import * as factories from "@/test/factories";

const NOT_FOUND = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };
const YOURSELF = { ok: false, error: "Change your own account on your Profile page." };
const DONE = { ok: true, data: null };
const EMAIL_TAKEN = "Someone already signs in with this email.";

async function signInAsAdmin() {
  const admin = await factories.createUser({ role: "admin", timezone: "Europe/Berlin" });
  await signInWithSession(admin);
  return admin;
}

async function userRow(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  return user;
}

async function sessionCount(userId: string) {
  return (await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId))).length;
}

async function startSession(userId: string) {
  return (await getAuth().$context).internalAdapter.createSession(userId);
}

function signInWithPassword(email: string, password: string) {
  return getAuth().api.signInEmail({ body: { email, password } });
}

describe("admin actions", () => {
  it("are a 404 for anyone who isn't an admin, and change nothing", async () => {
    const member = await factories.createUser();
    const other = await factories.createUser();
    await signInWithSession(member);

    const attempts = [
      () => addAccount({ name: "Mallory", email: "mallory@example.test", password: "a long enough password", admin: true }),
      () => setAccountRole(member.id, "admin"),
      () => setAccountRole(other.id, "admin"),
      () => setAccountDisabled(other.id, true),
      () => resetAccountPassword(other.id, "a long enough password", true),
      () => signOutAccount(other.id),
      () => deleteAccount(other.id),
      () => updateAccountDetails(other.id, { name: "Mallory", email: "mallory@example.test" }),
      () => setSignupsOpen(false),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject(NOT_FOUND);

    expect(await db.select({ role: users.role, banned: users.banned }).from(users)).toEqual([
      { role: "user", banned: false },
      { role: "user", banned: false },
    ]);
    expect(await userRow(other.id)).toMatchObject({ name: other.name, email: other.email });
    expect(await signupsOpen()).toBe(true);
  });

  it("are also checked by Better Auth, against the role saved in the database", async () => {
    const member = await factories.createUser();
    const other = await factories.createUser();
    await signInWithSession({ ...member, isAdmin: true });

    expect(await setAccountRole(other.id, "admin")).toMatchObject({ ok: false });
    expect(await setAccountDisabled(other.id, true)).toMatchObject({ ok: false });
    expect(await updateAccountDetails(other.id, { name: "Mallory", email: "mallory@example.test" })).toMatchObject({ ok: false });
    expect(await userRow(other.id)).toMatchObject({ role: "user", banned: false, name: other.name, email: other.email });
  });

  it("add people who can sign in right away, even while sign-ups are closed", async () => {
    await signInAsAdmin();
    await setSignupsOpen(false);

    expect(await addAccount({ name: "  Ada Lovelace ", email: "Ada@Example.test", password: "analytical engine", admin: false })).toEqual(
      DONE,
    );
    const [ada] = await db.select().from(users).where(eq(users.email, "ada@example.test"));
    expect(ada).toMatchObject({ name: "Ada Lovelace", role: "user", banned: false, timezone: "Europe/Berlin" });
    await expect(signInWithPassword("ada@example.test", "analytical engine")).resolves.toMatchObject({ user: { id: ada.id } });

    expect(await addAccount({ name: "Grace Hopper", email: "grace@example.test", password: "a long enough password", admin: true })).toEqual(
      DONE,
    );
    expect(await db.select({ role: users.role }).from(users).where(eq(users.email, "grace@example.test"))).toEqual([{ role: "admin" }]);
  });

  it("explain what's wrong with a new account before creating anything", async () => {
    await signInAsAdmin();
    await factories.createUser({ email: "taken@example.test" });

    expect(await addAccount({ name: "Someone", email: "TAKEN@example.test", password: "a long enough password", admin: false })).toEqual({
      ok: false,
      error: EMAIL_TAKEN,
      fieldErrors: { email: [EMAIL_TAKEN] },
    });
    expect(await addAccount({ name: " ", email: "not-an-email", password: "short", admin: false })).toMatchObject({
      ok: false,
      fieldErrors: { name: ["Enter their name."], email: ["Enter a valid email address."], password: ["Use at least 8 characters."] },
    });
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(2);
  });

  it("change someone's name and the email they sign in with, keeping their password and devices", async () => {
    await signInAsAdmin();
    const member = await factories.createUser({ name: "Ada", email: "ada@example.test" });
    await addPasswordLogin(member.id, "member password");
    await startSession(member.id);

    expect(await updateAccountDetails(member.id, { name: "  Ada Lovelace ", email: " Ada.Lovelace@Example.test " })).toEqual(DONE);
    expect(await userRow(member.id)).toMatchObject({ name: "Ada Lovelace", email: "ada.lovelace@example.test" });
    expect(await sessionCount(member.id)).toBe(1);
    await expect(signInWithPassword("ada.lovelace@example.test", "member password")).resolves.toMatchObject({ user: { id: member.id } });
    await expect(signInWithPassword("ada@example.test", "member password")).rejects.toMatchObject({
      body: { code: "INVALID_EMAIL_OR_PASSWORD" },
    });

    expect(await updateAccountDetails(member.id, { name: "Countess of Lovelace", email: "ada.lovelace@example.test" })).toEqual(DONE);
    expect(await userRow(member.id)).toMatchObject({ name: "Countess of Lovelace", email: "ada.lovelace@example.test" });
  });

  it("explain what's wrong with new details before changing anything", async () => {
    await signInAsAdmin();
    const member = await factories.createUser({ name: "Ada", email: "ada@example.test" });
    await factories.createUser({ email: "taken@example.test" });

    expect(await updateAccountDetails(member.id, { name: "Ada", email: "TAKEN@example.test" })).toEqual({
      ok: false,
      error: EMAIL_TAKEN,
      fieldErrors: { email: [EMAIL_TAKEN] },
    });
    expect(await updateAccountDetails(member.id, { name: " ", email: "not-an-email" })).toMatchObject({
      ok: false,
      fieldErrors: { name: ["Enter their name."], email: ["Enter a valid email address."] },
    });
    expect(await updateAccountDetails(member.id, { name: "A".repeat(101), email: "ada@example.test" })).toMatchObject({
      ok: false,
      fieldErrors: { name: ["Use at most 100 characters."] },
    });
    expect(await updateAccountDetails("not-an-id", { name: "Ada", email: "ada@example.test" })).toEqual({
      ok: false,
      error: "That account doesn't exist.",
    });
    expect(await userRow(member.id)).toMatchObject({ name: "Ada", email: "ada@example.test" });
  });

  it("make and remove admins", async () => {
    await signInAsAdmin();
    const member = await factories.createUser();

    expect(await setAccountRole(member.id, "admin")).toEqual(DONE);
    expect(await userRow(member.id)).toMatchObject({ role: "admin" });
    expect(await setAccountRole(member.id, "user")).toEqual(DONE);
    expect(await userRow(member.id)).toMatchObject({ role: "user" });

    expect(await setAccountRole(member.id, "owner" as never)).toEqual({ ok: false, error: "Unknown role." });
    expect(await setAccountRole("not-an-id", "admin")).toEqual({ ok: false, error: "That account doesn't exist." });
  });

  it("never change the admin's own account, so they can't lock themselves out", async () => {
    const admin = await signInAsAdmin();

    expect(await setAccountRole(admin.id, "user")).toEqual(YOURSELF);
    expect(await setAccountDisabled(admin.id, true)).toEqual(YOURSELF);
    expect(await resetAccountPassword(admin.id, "a long enough password", true)).toEqual(YOURSELF);
    expect(await signOutAccount(admin.id)).toEqual(YOURSELF);
    expect(await deleteAccount(admin.id)).toEqual(YOURSELF);
    expect(await updateAccountDetails(admin.id, { name: "Someone else", email: "else@example.test" })).toEqual(YOURSELF);
    expect(await userRow(admin.id)).toMatchObject({ role: "admin", banned: false, name: admin.name, email: admin.email });
    expect(await sessionCount(admin.id)).toBe(1);
  });

  it("disable an account: it's signed out everywhere and refused at sign-in until enabled again", async () => {
    await signInAsAdmin();
    const member = await factories.createUser();
    await addPasswordLogin(member.id, "member password");
    await startSession(member.id);

    expect(await setAccountDisabled(member.id, true)).toEqual(DONE);
    expect(await sessionCount(member.id)).toBe(0);
    await expect(signInWithPassword(member.email, "member password")).rejects.toMatchObject({
      body: { code: "BANNED_USER", message: "This account is disabled. Ask an admin to turn it back on." },
    });

    expect(await setAccountDisabled(member.id, false)).toEqual(DONE);
    await expect(signInWithPassword(member.email, "member password")).resolves.toMatchObject({ user: { id: member.id } });
  });

  it("reset a password, signing them out everywhere only when asked", async () => {
    await signInAsAdmin();
    const member = await factories.createUser();
    await addPasswordLogin(member.id, "forgotten password");
    await startSession(member.id);

    expect(await resetAccountPassword(member.id, "temporary password", false)).toEqual(DONE);
    expect(await passwordMatches(member.id, "temporary password")).toBe(true);
    expect(await sessionCount(member.id)).toBe(1);

    expect(await resetAccountPassword(member.id, "another temporary one", true)).toEqual(DONE);
    expect(await passwordMatches(member.id, "another temporary one")).toBe(true);
    expect(await sessionCount(member.id)).toBe(0);

    expect(await resetAccountPassword(member.id, "short", false)).toEqual({ ok: false, error: "Use at least 8 characters." });
    expect(await passwordMatches(member.id, "another temporary one")).toBe(true);
  });

  it("give a password to someone who so far only signs in with GitHub", async () => {
    await signInAsAdmin();
    const member = await factories.createUser();
    await db.insert(accounts).values({ userId: member.id, providerId: "github", accountId: "gh-member" });

    expect(await resetAccountPassword(member.id, "first password", false)).toEqual(DONE);
    expect(await getSignInMethods(member.id)).toEqual({ hasPassword: true, providers: ["github"] });
    expect(await passwordMatches(member.id, "first password")).toBe(true);
  });

  it("sign someone out everywhere without touching anyone else", async () => {
    const admin = await signInAsAdmin();
    const member = await factories.createUser();
    await startSession(member.id);
    await startSession(member.id);

    expect(await signOutAccount(member.id)).toEqual(DONE);
    expect(await sessionCount(member.id)).toBe(0);
    expect(await sessionCount(admin.id)).toBe(1);
  });

  it("delete an account with everything it logged, and nobody else's", async () => {
    await signInAsAdmin();
    const member = await factories.createUser();
    const project = await factories.createProject(member.id);
    await factories.createWorkLog(member.id, { projectId: project.id });
    await addPasswordLogin(member.id, "member password");
    const neighbour = await factories.createUser();
    await factories.createWorkLog(neighbour.id);

    expect(await deleteAccount(member.id)).toEqual(DONE);
    expect(await userRow(member.id)).toBeUndefined();
    expect(await db.select().from(projects).where(eq(projects.userId, member.id))).toEqual([]);
    expect(await db.select().from(workLogs).where(eq(workLogs.userId, member.id))).toEqual([]);
    expect(await db.select().from(accounts).where(eq(accounts.userId, member.id))).toEqual([]);
    expect(await db.select().from(workLogs).where(eq(workLogs.userId, neighbour.id))).toHaveLength(1);
  });

  it("open and close sign-ups", async () => {
    await signInAsAdmin();

    expect(await signupsOpen()).toBe(true);
    expect(await setSignupsOpen(false)).toEqual(DONE);
    expect(await signupsOpen()).toBe(false);
    expect(await setSignupsOpen(true)).toEqual(DONE);
    expect(await signupsOpen()).toBe(true);
    expect(await db.select({ open: appSettings.signupEnabled }).from(appSettings)).toEqual([{ open: true }]);
  });
});
