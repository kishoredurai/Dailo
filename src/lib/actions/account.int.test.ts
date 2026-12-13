import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { accounts, sessions } from "@/db/schema";
import { setPassword } from "@/lib/actions/account";
import { getAuth } from "@/lib/auth";
import { getSignInMethods } from "@/lib/queries/account";
import { addPasswordLogin, passwordMatches, signInWithSession } from "@/test/auth";
import * as factories from "@/test/factories";
import { signInAs, testRequestHeaders } from "@/test/session";

async function linkGitHub(userId: string) {
  await db.insert(accounts).values({ userId, providerId: "github", accountId: `github-${userId}` });
}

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
