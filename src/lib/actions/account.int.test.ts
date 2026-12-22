import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { accounts, appSettings, sessions } from "@/db/schema";
import { disconnectAccount } from "@/lib/actions/account";
import { getLinkedAccounts, getSignInMethods } from "@/lib/queries/account";
import { signInWithSession } from "@/test/auth";
import * as factories from "@/test/factories";

async function link(userId: string, providerId: string, accountId = `${providerId}-${userId}`) {
  const [account] = await db.insert(accounts).values({ userId, providerId, accountId }).returning({ id: accounts.id });
  return account.id;
}

async function turnOnGitHub() {
  await db.insert(appSettings).values({ githubSignInEnabled: true });
}

/** A password login from before everyone signed in with Google. */
async function oldPassword(userId: string) {
  const [account] = await db
    .insert(accounts)
    .values({ userId, providerId: "credential", accountId: userId, password: "left from before" })
    .returning({ id: accounts.id });
  return account.id;
}

describe("getLinkedAccounts", () => {
  it("lists Google and GitHub logins, but not a password", async () => {
    const user = await factories.createUser();
    await oldPassword(user.id);
    const google = await link(user.id, "google");
    const github = await link(user.id, "github");

    expect(await getLinkedAccounts(user.id)).toEqual([
      { id: google, provider: "google", linkedAt: expect.any(String) },
      { id: github, provider: "github", linkedAt: expect.any(String) },
    ]);
  });
});

describe("disconnectAccount", () => {
  it("disconnects GitHub while Google is still there to sign in with", async () => {
    const user = await factories.createUser();
    await link(user.id, "google");
    const github = await link(user.id, "github");
    await signInWithSession(user);

    expect(await disconnectAccount(github)).toEqual({ ok: true, data: null });

    expect(await getSignInMethods(user.id)).toEqual({ providers: ["google"] });
  });

  it("disconnects a Google account while another one is still connected", async () => {
    const user = await factories.createUser();
    const first = await link(user.id, "google", "google-first");
    const second = await link(user.id, "google", "google-second");
    await signInWithSession(user);

    expect(await disconnectAccount(first)).toEqual({ ok: true, data: null });

    expect((await getLinkedAccounts(user.id)).map((account) => account.id)).toEqual([second]);
  });

  it("keeps the last Google account, even with GitHub connected", async () => {
    const user = await factories.createUser();
    const google = await link(user.id, "google");
    await link(user.id, "github");
    await turnOnGitHub();
    await signInWithSession(user);

    expect(await disconnectAccount(google)).toEqual({
      ok: false,
      error: "Everyone signs in to Dailo with Google, so your last Google account stays connected.",
    });
    expect(await getSignInMethods(user.id)).toEqual({ providers: ["google", "github"] });
  });

  it("doesn't count a login the admin turned off", async () => {
    const user = await factories.createUser();
    const google = await link(user.id, "google");
    await link(user.id, "github");
    await signInWithSession(user);

    expect(await disconnectAccount(google)).toEqual({
      ok: false,
      error: "Google is how you sign in, so it can't be disconnected.",
    });
    expect(await getSignInMethods(user.id)).toEqual({ providers: ["google", "github"] });
  });

  it("won't remove the only way to sign in", async () => {
    const user = await factories.createUser();
    await oldPassword(user.id);
    const github = await link(user.id, "github");
    await signInWithSession(user);

    expect(await disconnectAccount(github)).toEqual({
      ok: false,
      error: "GitHub is how you sign in, so it can't be disconnected.",
    });
    expect(await getSignInMethods(user.id)).toEqual({ providers: ["github"] });
  });

  it("only disconnects the user's own GitHub or Google logins, never a password", async () => {
    const user = await factories.createUser();
    await link(user.id, "google");
    await link(user.id, "github");
    const password = await oldPassword(user.id);
    const other = await factories.createUser();
    await link(other.id, "google");
    const othersGitHub = await link(other.id, "github");
    await signInWithSession(user);

    const refused = { ok: false, error: "That account isn't connected anymore." };
    expect(await disconnectAccount(password)).toEqual(refused);
    expect(await disconnectAccount(othersGitHub)).toEqual(refused);
    expect(await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, password))).toHaveLength(1);
    expect(await getSignInMethods(user.id)).toEqual({ providers: ["google", "github"] });
    expect(await getSignInMethods(other.id)).toEqual({ providers: ["google", "github"] });
  });

  it("asks for a fresh sign-in when the session is more than a day old", async () => {
    const user = await factories.createUser();
    await link(user.id, "google");
    const github = await link(user.id, "github");
    await signInWithSession(user);
    await db
      .update(sessions)
      .set({ createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) })
      .where(eq(sessions.userId, user.id));

    expect(await disconnectAccount(github)).toEqual({
      ok: false,
      error: "For your security, sign out and back in, then disconnect GitHub.",
    });
    expect(await getSignInMethods(user.id)).toMatchObject({ providers: ["google", "github"] });
  });
});

describe("getSignInMethods", () => {
  it("lists each linked provider once, oldest first, and nothing for a password", async () => {
    const user = await factories.createUser();
    await link(user.id, "github");
    await link(user.id, "google", "google-first");
    await link(user.id, "google", "google-second");
    const passwordOnly = await factories.createUser();
    await oldPassword(passwordOnly.id);

    expect(await getSignInMethods(user.id)).toEqual({ providers: ["github", "google"] });
    expect(await getSignInMethods(passwordOnly.id)).toEqual({ providers: [] });
  });
});
