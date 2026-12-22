import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { appSettings, sessions, users } from "@/db/schema";
import { setGitHubSignIn } from "@/lib/actions/admin";
import { getSignInMethods } from "@/lib/queries/account";
import { getProviderSwitches, getSignInProviders } from "@/lib/sign-in-providers";
import { continueWithGitHub, DONE_PAGE, FAILED_PAGE, signInWithGoogle, signInWithSession } from "@/test/auth";
import * as factories from "@/test/factories";

const SIGNED_IN = { to: DONE_PAGE, error: null };
const NOT_CONNECTED = { to: FAILED_PAGE, error: "GITHUB_NOT_CONNECTED" };
const TURNED_OFF = { to: null, error: "SIGN_IN_OFF" };

async function joinWithGoogle(email: string) {
  const { data } = await signInWithGoogle(email);
  if (!data) throw new Error(`${email} couldn't join with Google.`);
  return data.user;
}

async function setGitHubSwitch(on: boolean) {
  await db
    .insert(appSettings)
    .values({ githubSignInEnabled: on })
    .onConflictDoUpdate({ target: appSettings.id, set: { githubSignInEnabled: on } });
}

describe("signing in with GitHub", () => {
  beforeEach(() => setGitHubSwitch(true));

  it("never creates an account: everyone starts with Google", async () => {
    expect(await continueWithGitHub({ id: "gh-1", email: "new@example.test" })).toEqual({
      to: FAILED_PAGE,
      error: "signup_disabled",
    });
    expect(await db.select().from(users)).toEqual([]);
  });

  it("doesn't join an account because the email matches, not even one the admin added", async () => {
    const member = await joinWithGoogle("member@example.test");
    const added = await factories.createUser({ email: "added@example.test", emailVerified: true });
    await db.delete(sessions);

    expect(await continueWithGitHub({ id: "gh-1", email: "member@example.test" })).toEqual(NOT_CONNECTED);
    expect(await continueWithGitHub({ id: "gh-2", email: "added@example.test" })).toEqual(NOT_CONNECTED);
    expect(await getSignInMethods(member.id)).toEqual({ providers: ["google"] });
    expect(await getSignInMethods(added.id)).toEqual({ providers: [] });
    expect(await db.select().from(sessions)).toEqual([]);
  });

  it("works once GitHub is connected on the Profile, whatever email it has", async () => {
    const member = await joinWithGoogle("member@example.test");
    const github = { id: "gh-1", email: "someone.else@example.test" };

    expect(await continueWithGitHub(github, member)).toEqual(SIGNED_IN);
    expect(await getSignInMethods(member.id)).toEqual({ providers: ["google", "github"] });

    await db.delete(sessions);
    expect(await continueWithGitHub(github)).toEqual(SIGNED_IN);
    expect(await db.select({ userId: sessions.userId }).from(sessions)).toEqual([{ userId: member.id }]);
  });
});

describe("the admin's GitHub switch", () => {
  it("is off until the admin turns it on, which offers GitHub next to Google", async () => {
    expect((await getProviderSwitches()).github).toBe(false);
    expect(await getSignInProviders()).toEqual(["google"]);

    await signInWithSession(await factories.createUser({ role: "admin" }));
    expect(await setGitHubSignIn(true)).toEqual({ ok: true, data: null });
    expect(await getSignInProviders()).toEqual(["google", "github"]);
    expect(await setGitHubSignIn(false)).toEqual({ ok: true, data: null });
    expect(await getSignInProviders()).toEqual(["google"]);
  });

  it("keeps GitHub from signing in or being connected while off, even for people who connected it", async () => {
    const member = await joinWithGoogle("member@example.test");
    const github = { id: "gh-1", email: "member@example.test" };
    await setGitHubSwitch(true);
    expect(await continueWithGitHub(github, member)).toEqual(SIGNED_IN);

    await setGitHubSwitch(false);
    expect(await continueWithGitHub(github)).toEqual(TURNED_OFF);
    expect(await continueWithGitHub({ id: "gh-2", email: "other@example.test" }, member)).toEqual(TURNED_OFF);
    expect(await getSignInMethods(member.id)).toEqual({ providers: ["google", "github"] });
  });

  it("can't be turned on without GitHub's keys, and offers nothing while they're missing", async () => {
    await signInWithSession(await factories.createUser({ role: "admin" }));
    vi.stubEnv("GITHUB_CLIENT_SECRET", "");
    try {
      expect(await setGitHubSignIn(true)).toEqual({
        ok: false,
        error: "Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET on the server first.",
      });
      expect((await getProviderSwitches()).github).toBe(false);

      await setGitHubSwitch(true);
      expect(await getSignInProviders()).toEqual(["google"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
