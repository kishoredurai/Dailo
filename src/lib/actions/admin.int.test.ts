import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { accounts, appSettings, projects, sessions, users, workLogs } from "@/db/schema";
import {
  addAccount,
  deleteAccount,
  setAccountDisabled,
  setGitHubSignIn,
  setOidcSignIn,
  setSignupsOpen,
  signOutAccount,
  updateAccountDetails,
} from "@/lib/actions/admin";
import { getAuth } from "@/lib/auth";
import { getSignInMethods } from "@/lib/queries/account";
import { getProviderSwitches } from "@/lib/sign-in-providers";
import { signupsOpen } from "@/lib/signups";
import { signInWithGoogle, signInWithSession } from "@/test/auth";
import * as factories from "@/test/factories";
import { testRequestHeaders } from "@/test/session";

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

describe("admin actions", () => {
  it("are a 404 for anyone who isn't an admin, and change nothing", async () => {
    const member = await factories.createUser();
    const other = await factories.createUser();
    await signInWithSession(member);

    const attempts = [
      () => addAccount({ name: "Mallory", email: "mallory@example.test" }),
      () => setAccountDisabled(other.id, true),
      () => signOutAccount(other.id),
      () => deleteAccount(other.id),
      () => updateAccountDetails(other.id, { name: "Mallory", email: "mallory@example.test" }),
      () => setSignupsOpen(false),
      () => setGitHubSignIn(true),
      () => setOidcSignIn(true),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject(NOT_FOUND);

    expect(await db.select({ role: users.role, banned: users.banned }).from(users)).toEqual([
      { role: "user", banned: false },
      { role: "user", banned: false },
    ]);
    expect(await userRow(other.id)).toMatchObject({ name: other.name, email: other.email });
    expect(await signupsOpen()).toBe(true);
    expect(await getProviderSwitches()).toEqual({ oidc: false, github: false });
  });

  it("are also checked by Better Auth, against the role saved in the database", async () => {
    const member = await factories.createUser();
    const other = await factories.createUser();
    await signInWithSession({ ...member, isAdmin: true });

    expect(await addAccount({ name: "Mallory", email: "mallory@example.test" })).toMatchObject({ ok: false });
    expect(await setAccountDisabled(other.id, true)).toMatchObject({ ok: false });
    expect(await updateAccountDetails(other.id, { name: "Mallory", email: "mallory@example.test" })).toMatchObject({ ok: false });
    expect(await userRow(other.id)).toMatchObject({ role: "user", banned: false, name: other.name, email: other.email });
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(2);
  });

  it("never make anyone else an admin or give them a password, even through Better Auth directly", async () => {
    await signInAsAdmin();
    const member = await factories.createUser();
    const headers = testRequestHeaders();

    await expect(getAuth().api.setRole({ body: { userId: member.id, role: "admin" }, headers })).rejects.toMatchObject({
      status: "FORBIDDEN",
    });
    await expect(
      getAuth().api.setUserPassword({ body: { userId: member.id, newPassword: "a long enough password" }, headers }),
    ).rejects.toMatchObject({ status: "FORBIDDEN" });
    await expect(getAuth().api.impersonateUser({ body: { userId: member.id }, headers })).rejects.toMatchObject({
      status: "FORBIDDEN",
    });
    expect(await userRow(member.id)).toMatchObject({ role: "user" });
    expect(await getSignInMethods(member.id)).toEqual({ providers: [] });
  });

  it("add people whose first Google sign-in joins their account, even while sign-ups are closed", async () => {
    await signInAsAdmin();
    await setSignupsOpen(false);

    expect(await addAccount({ name: "  Ada Lovelace ", email: "Ada@Example.test" })).toEqual(DONE);
    const [ada] = await db.select().from(users).where(eq(users.email, "ada@example.test"));
    expect(ada).toMatchObject({ name: "Ada Lovelace", role: "user", banned: false, emailVerified: true, timezone: "Europe/Berlin" });
    expect(await getSignInMethods(ada.id)).toEqual({ providers: [] });

    const signIn = await signInWithGoogle("ada@example.test");
    expect(signIn.data?.user.id).toBe(ada.id);
    expect(await getSignInMethods(ada.id)).toEqual({ providers: ["google"] });
    expect(await userRow(ada.id)).toMatchObject({ name: "Ada Lovelace" });
    await expect(signInWithGoogle("grace@example.test")).rejects.toMatchObject({ body: { code: "SIGNUP_CLOSED" } });
  });

  it("explain what's wrong with a new account before creating anything", async () => {
    await signInAsAdmin();
    await factories.createUser({ email: "taken@example.test" });

    expect(await addAccount({ name: "Someone", email: "TAKEN@example.test" })).toEqual({
      ok: false,
      error: EMAIL_TAKEN,
      fieldErrors: { email: [EMAIL_TAKEN] },
    });
    expect(await addAccount({ name: " ", email: "not-an-email" })).toMatchObject({
      ok: false,
      fieldErrors: { name: ["Enter their name."], email: ["Enter a valid email address."] },
    });
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(2);
  });

  it("change someone's name and email, keeping their devices and their Google sign-in", async () => {
    await signInAsAdmin();
    const joined = await signInWithGoogle("ada@example.test", "google-ada");
    const memberId = joined.data!.user.id;

    expect(await updateAccountDetails(memberId, { name: "  Ada Lovelace ", email: " Ada.Lovelace@Example.test " })).toEqual(DONE);
    expect(await userRow(memberId)).toMatchObject({ name: "Ada Lovelace", email: "ada.lovelace@example.test" });
    expect(await sessionCount(memberId)).toBe(1);
    expect((await signInWithGoogle("ada@example.test", "google-ada")).data?.user.id).toBe(memberId);

    expect(await updateAccountDetails(memberId, { name: "Countess of Lovelace", email: "ada.lovelace@example.test" })).toEqual(DONE);
    expect(await userRow(memberId)).toMatchObject({ name: "Countess of Lovelace", email: "ada.lovelace@example.test" });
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

  it("never change the admin's own account, so they can't lock themselves out", async () => {
    const admin = await signInAsAdmin();

    expect(await setAccountDisabled(admin.id, true)).toEqual(YOURSELF);
    expect(await signOutAccount(admin.id)).toEqual(YOURSELF);
    expect(await deleteAccount(admin.id)).toEqual(YOURSELF);
    expect(await updateAccountDetails(admin.id, { name: "Someone else", email: "else@example.test" })).toEqual(YOURSELF);
    expect(await userRow(admin.id)).toMatchObject({ role: "admin", banned: false, name: admin.name, email: admin.email });
    expect(await sessionCount(admin.id)).toBe(1);
  });

  it("disable an account: it's signed out everywhere and refused at sign-in until enabled again", async () => {
    await signInAsAdmin();
    const joined = await signInWithGoogle("member@example.test");
    const memberId = joined.data!.user.id;

    expect(await setAccountDisabled(memberId, true)).toEqual(DONE);
    expect(await sessionCount(memberId)).toBe(0);
    await expect(signInWithGoogle("member@example.test")).rejects.toMatchObject({
      body: { code: "BANNED_USER", message: "This account is disabled. Ask the admin to turn it back on." },
    });

    expect(await setAccountDisabled(memberId, false)).toEqual(DONE);
    expect((await signInWithGoogle("member@example.test")).data?.user.id).toBe(memberId);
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
    await db.insert(accounts).values({ userId: member.id, providerId: "google", accountId: "google-member" });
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
