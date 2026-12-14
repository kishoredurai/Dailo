import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { accounts, sessions } from "@/db/schema";
import { disconnectAccount, setPassword } from "@/lib/actions/account";
import { getAuth } from "@/lib/auth";
import { getLinkedAccounts, getSignInMethods } from "@/lib/queries/account";
import { addPasswordLogin, passwordMatches, signInWithSession } from "@/test/auth";
import * as factories from "@/test/factories";
import { signInAs, testRequestHeaders } from "@/test/session";

async function linkGitHub(userId: string) {
  return linkProvider(userId, "github");
}

async function linkProvider(userId: string, providerId: string) {
  const [account] = await db
    .insert(accounts)
    .values({ userId, providerId, accountId: `${providerId}-${userId}` })
    .returning({ id: accounts.id });
  return account.id;
}

describe("getLinkedAccounts", () => {
  it("lists GitHub and Google logins, but not the password", async () => {
    const user = await factories.createUser();
    await addPasswordLogin(user.id, "a long enough password");
    const github = await linkGitHub(user.id);
    const google = await linkProvider(user.id, "google");

    expect(await getLinkedAccounts(user.id)).toEqual([
      { id: github, provider: "github", linkedAt: expect.any(String) },
      { id: google, provider: "google", linkedAt: expect.any(String) },
    ]);
  });
});

describe("disconnectAccount", () => {
  it("disconnects GitHub when the password is still there to sign in with", async () => {
    const user = await factories.createUser();
    await addPasswordLogin(user.id, "a long enough password");
    const github = await linkGitHub(user.id);
    await signInWithSession(user);

    expect(await disconnectAccount(github)).toEqual({ ok: true, data: null });

    expect(await getSignInMethods(user.id)).toEqual({ hasPassword: true, providers: [] });
  });

  it("can disconnect one provider while another is still linked", async () => {
    const user = await factories.createUser();
    const github = await linkGitHub(user.id);
    await linkProvider(user.id, "google");
    await signInWithSession(user);

    expect(await disconnectAccount(github)).toEqual({ ok: true, data: null });

    expect(await getSignInMethods(user.id)).toEqual({ hasPassword: false, providers: ["google"] });
  });

  it("won't remove the only way to sign in", async () => {
    const user = await factories.createUser();
    const github = await linkGitHub(user.id);
    await signInWithSession(user);

    expect(await disconnectAccount(github)).toEqual({
      ok: false,
      error: "GitHub is your only way to sign in. Set a password first.",
    });
    expect(await getSignInMethods(user.id)).toEqual({ hasPassword: false, providers: ["github"] });
  });

  it("only disconnects the user's own GitHub or Google logins, never the password", async () => {
    const user = await factories.createUser();
    await addPasswordLogin(user.id, "a long enough password");
    await linkGitHub(user.id);
    const [password] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.providerId, "credential"));
    const other = await factories.createUser();
    await addPasswordLogin(other.id, "another long password");
    const othersGitHub = await linkGitHub(other.id);
    await signInWithSession(user);

    const refused = { ok: false, error: "That account isn't connected anymore." };
    expect(await disconnectAccount(password.id)).toEqual(refused);
    expect(await disconnectAccount(othersGitHub)).toEqual(refused);
    expect(await getSignInMethods(user.id)).toEqual({ hasPassword: true, providers: ["github"] });
    expect(await getSignInMethods(other.id)).toEqual({ hasPassword: true, providers: ["github"] });
  });

  it("asks for a fresh sign-in when the session is more than a day old", async () => {
    const user = await factories.createUser();
    await addPasswordLogin(user.id, "a long enough password");
    const github = await linkGitHub(user.id);
    await signInWithSession(user);
    await db
      .update(sessions)
      .set({ createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) })
      .where(eq(sessions.userId, user.id));

    expect(await disconnectAccount(github)).toEqual({
      ok: false,
      error: "For your security, sign out and back in, then disconnect GitHub.",
    });
    expect(await getSignInMethods(user.id)).toMatchObject({ providers: ["github"] });
  });
});

describe("getSignInMethods", () => {
  it("lists linked providers and only counts a password that is actually set", async () => {
    const githubOnly = await factories.createUser();
    await linkGitHub(githubOnly.id);
    const both = await factories.createUser();
    await addPasswordLogin(both.id, "a long enough password");
    await linkGitHub(both.id);

    expect(await getSignInMethods(githubOnly.id)).toEqual({ hasPassword: false, providers: ["github"] });
    expect(await getSignInMethods(both.id)).toEqual({ hasPassword: true, providers: ["github"] });
  });
});

describe("setPassword", () => {
  it("lets an account that signs in with GitHub add a password", async () => {
    const user = await factories.createUser();
    await linkGitHub(user.id);
    await signInWithSession(user);

    expect(await setPassword("correct horse battery")).toEqual({ ok: true, data: null });

    expect(await getSignInMethods(user.id)).toEqual({ hasPassword: true, providers: ["github"] });
    expect(await passwordMatches(user.id, "correct horse battery")).toBe(true);
  });

  it("won't overwrite an existing password, which needs the current one to change", async () => {
    const user = await factories.createUser();
    await addPasswordLogin(user.id, "original password");
    await signInWithSession(user);

    expect(await setPassword("a different password")).toEqual({
      ok: false,
      error: "Your account already has a password. Change it instead.",
    });
    expect(await passwordMatches(user.id, "original password")).toBe(true);
  });

  it("rejects passwords outside the length limits before touching the account", async () => {
    const user = await factories.createUser();
    await linkGitHub(user.id);
    await signInWithSession(user);

    expect(await setPassword("short")).toEqual({ ok: false, error: "Use at least 8 characters." });
    expect(await setPassword("x".repeat(129))).toEqual({ ok: false, error: "Use at most 128 characters." });
    expect(await getSignInMethods(user.id)).toMatchObject({ hasPassword: false });
  });

  it("needs a real session, not just a signed-in user", async () => {
    const user = await factories.createUser();
    await linkGitHub(user.id);
    signInAs(user);

    expect(await setPassword("correct horse battery")).toMatchObject({ ok: false });
    expect(await getSignInMethods(user.id)).toMatchObject({ hasPassword: false });
  });
});

describe("changing a password through Better Auth, as the settings form does", () => {
  it("rejects a wrong current password with the code the form turns into a field error", async () => {
    const user = await factories.createUser();
    await addPasswordLogin(user.id, "original password");
    await signInWithSession(user);

    await expect(
      getAuth().api.changePassword({
        body: { currentPassword: "not my password", newPassword: "brand new password" },
        headers: testRequestHeaders(),
      }),
    ).rejects.toMatchObject({ body: { code: "INVALID_PASSWORD" } });
    expect(await passwordMatches(user.id, "original password")).toBe(true);
  });

  it("can sign out other devices while keeping this one signed in", async () => {
    const user = await factories.createUser();
    await addPasswordLogin(user.id, "original password");
    const phone = await (await getAuth().$context).internalAdapter.createSession(user.id);
    await signInWithSession(user);

    const { token } = await getAuth().api.changePassword({
      body: { currentPassword: "original password", newPassword: "brand new password", revokeOtherSessions: true },
      headers: testRequestHeaders(),
    });

    expect(await passwordMatches(user.id, "brand new password")).toBe(true);
    expect(token).not.toBe(phone.token);
    expect(await db.select({ token: sessions.token }).from(sessions).where(eq(sessions.userId, user.id))).toEqual([{ token }]);
  });
});
