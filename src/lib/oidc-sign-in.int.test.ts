import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { accounts, appSettings, sessions, users } from "@/db/schema";
import { disconnectAccount } from "@/lib/actions/account";
import { addAccount, setOidcSignIn, setSignupsOpen } from "@/lib/actions/admin";
import { providerLabels } from "@/lib/auth-providers";
import { getSignInMethods } from "@/lib/queries/account";
import { getProviderSwitches, getSignInProviders } from "@/lib/sign-in-providers";
import { continueWithSso, DONE_PAGE, FAILED_PAGE, signInWithSession } from "@/test/auth";
import * as factories from "@/test/factories";
import { fakeSsoProvider } from "@/test/sso";

fakeSsoProvider();

const SIGNED_IN = { to: DONE_PAGE, error: null };
const TURNED_OFF = { to: null, error: "SIGN_IN_OFF" };
const DONE = { ok: true, data: null };

async function setSwitches(on: { oidcSignInEnabled?: boolean; githubSignInEnabled?: boolean }) {
  await db.insert(appSettings).values(on).onConflictDoUpdate({ target: appSettings.id, set: on });
}

async function signInAsAdmin() {
  await signInWithSession(await factories.createUser({ role: "admin", emailVerified: true }));
}

/** Whose sessions there are, in no particular order. */
async function sessionUsers() {
  return new Set((await db.select({ userId: sessions.userId }).from(sessions)).map(({ userId }) => userId));
}

async function link(userId: string, providerId: string) {
  const [account] = await db
    .insert(accounts)
    .values({ userId, providerId, accountId: `${providerId}-${userId}` })
    .returning({ id: accounts.id });
  return account.id;
}

describe("signing in with the SSO provider", () => {
  beforeEach(() => setSwitches({ oidcSignInEnabled: true }));

  it("creates an account, like Google", async () => {
    expect(await continueWithSso({ sub: "kc-1", email: "Ada@Example.test", name: "Ada Lovelace" })).toEqual(SIGNED_IN);

    const [ada] = await db.select().from(users);
    expect(ada).toMatchObject({ name: "Ada Lovelace", email: "ada@example.test", emailVerified: true, role: "user" });
    expect(await getSignInMethods(ada.id)).toEqual({ providers: ["oidc"] });
    expect(await sessionUsers()).toEqual(new Set([ada.id]));
  });

  it("names people after their username when the provider has no name for them", async () => {
    expect(await continueWithSso({ sub: "kc-1", email: "grace@example.test", preferred_username: "grace" })).toEqual(SIGNED_IN);
    expect(await continueWithSso({ sub: "kc-2", email: "alan.turing@example.test" })).toEqual(SIGNED_IN);

    expect((await db.select({ name: users.name }).from(users).orderBy(users.createdAt)).map(({ name }) => name)).toEqual([
      "grace",
      "alan.turing",
    ]);
  });

  it("signs in to the account with the same verified email, the admin's too, then knows the login by its ID", async () => {
    const admin = await factories.createUser({ email: "admin@example.test", role: "admin", emailVerified: true });
    const member = await factories.createUser({ email: "member@example.test", emailVerified: true });

    expect(await continueWithSso({ sub: "kc-admin", email: "admin@example.test" })).toEqual(SIGNED_IN);
    expect(await continueWithSso({ sub: "kc-member", email: "member@example.test" })).toEqual(SIGNED_IN);
    expect(await sessionUsers()).toEqual(new Set([admin.id, member.id]));
    expect(await getSignInMethods(admin.id)).toEqual({ providers: ["oidc"] });

    await db.delete(sessions);
    expect(await continueWithSso({ sub: "kc-member", email: "new.address@example.test" })).toEqual(SIGNED_IN);
    expect(await sessionUsers()).toEqual(new Set([member.id]));
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(2);
  });

  it("refuses an email the provider hasn't verified, for new and existing accounts", async () => {
    const member = await factories.createUser({ email: "member@example.test", emailVerified: true });

    expect(await continueWithSso({ sub: "kc-1", email: "new@example.test", email_verified: false })).toEqual({
      to: FAILED_PAGE,
      error: "EMAIL_NOT_VERIFIED",
    });
    expect(await continueWithSso({ sub: "kc-2", email: "member@example.test", email_verified: false })).toEqual({
      to: FAILED_PAGE,
      error: "account_not_linked",
    });
    expect(await db.select({ id: users.id }).from(users)).toEqual([{ id: member.id }]);
    expect(await getSignInMethods(member.id)).toEqual({ providers: [] });
    expect(await sessionUsers()).toEqual(new Set());
  });

  it("follows the sign-ups switch, though people the admin added can still join", async () => {
    await signInAsAdmin();
    await setSignupsOpen(false);

    expect(await continueWithSso({ sub: "kc-1", email: "new@example.test" })).toEqual({ to: FAILED_PAGE, error: "SIGNUP_CLOSED" });
    expect(await addAccount({ name: "Ada Lovelace", email: "ada@example.test" })).toEqual(DONE);
    expect(await continueWithSso({ sub: "kc-2", email: "ada@example.test" })).toEqual(SIGNED_IN);

    const [ada] = await db.select().from(users).where(eq(users.email, "ada@example.test"));
    expect(await getSignInMethods(ada.id)).toEqual({ providers: ["oidc"] });
    expect(await db.select().from(users).where(eq(users.email, "new@example.test"))).toEqual([]);
  });

  it("can be connected on the Profile, whatever email it has, and then signs in", async () => {
    const member = await factories.createUser({ email: "member@example.test", emailVerified: true });
    const sso = { sub: "kc-1", email: "someone.else@example.test" };

    expect(await continueWithSso(sso, member)).toEqual(SIGNED_IN);
    expect(await getSignInMethods(member.id)).toEqual({ providers: ["oidc"] });

    await db.delete(sessions);
    expect(await continueWithSso(sso)).toEqual(SIGNED_IN);
    expect(await sessionUsers()).toEqual(new Set([member.id]));
  });
});

describe("the admin's SSO switch", () => {
  it("is off until the admin turns it on, which offers the provider by its name next to Google", async () => {
    expect((await getProviderSwitches()).oidc).toBe(false);
    expect(await getSignInProviders()).toEqual(["google"]);
    expect(providerLabels().oidc).toBe("Keycloak");

    await signInAsAdmin();
    expect(await setOidcSignIn(true)).toEqual(DONE);
    expect(await getSignInProviders()).toEqual(["google", "oidc"]);
    expect(await setOidcSignIn(false)).toEqual(DONE);
    expect(await getSignInProviders()).toEqual(["google"]);
  });

  it("keeps the provider from signing anyone in or being connected while off", async () => {
    const member = await factories.createUser({ email: "member@example.test", emailVerified: true });
    const sso = { sub: "kc-1", email: "member@example.test" };
    await setSwitches({ oidcSignInEnabled: true });
    expect(await continueWithSso(sso)).toEqual(SIGNED_IN);
    await db.delete(sessions);

    await setSwitches({ oidcSignInEnabled: false });
    expect(await continueWithSso(sso)).toEqual(TURNED_OFF);
    expect(await continueWithSso({ sub: "kc-2", email: "new@example.test" })).toEqual(TURNED_OFF);
    expect(await sessionUsers()).toEqual(new Set());
    expect(await continueWithSso({ sub: "kc-3", email: "other@example.test" }, member)).toEqual(TURNED_OFF);
    expect(await getSignInMethods(member.id)).toEqual({ providers: ["oidc"] });
    expect(await db.select({ id: users.id }).from(users)).toEqual([{ id: member.id }]);
  });

  it("can't be turned on without the provider's settings, and offers nothing while they're missing", async () => {
    await signInAsAdmin();
    vi.stubEnv("OIDC_CLIENT_SECRET", "");
    try {
      expect(await setOidcSignIn(true)).toEqual({
        ok: false,
        error: "Set OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET on the server first.",
      });
      expect((await getProviderSwitches()).oidc).toBe(false);

      await setSwitches({ oidcSignInEnabled: true });
      expect(await getSignInProviders()).toEqual(["google"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("disconnecting it on the Profile", () => {
  it("lets Google go while the SSO login stays, but not the last of them", async () => {
    await setSwitches({ oidcSignInEnabled: true, githubSignInEnabled: true });
    const user = await factories.createUser({ emailVerified: true });
    const google = await link(user.id, "google");
    const sso = await link(user.id, "oidc");
    await link(user.id, "github");
    await signInWithSession(user);

    expect(await disconnectAccount(google)).toEqual(DONE);
    expect(await disconnectAccount(sso)).toEqual({
      ok: false,
      error: "Everyone signs in to Dailo with Google or Keycloak, so your last Keycloak account stays connected.",
    });
    expect(await getSignInMethods(user.id)).toEqual({ providers: ["oidc", "github"] });
  });

  it("doesn't count the SSO login while the provider is off", async () => {
    const user = await factories.createUser({ emailVerified: true });
    const google = await link(user.id, "google");
    const sso = await link(user.id, "oidc");
    await signInWithSession(user);

    expect(await disconnectAccount(google)).toEqual({
      ok: false,
      error: "Google is how you sign in, so it can't be disconnected.",
    });
    expect(await disconnectAccount(sso)).toEqual(DONE);
    expect(await getSignInMethods(user.id)).toEqual({ providers: ["google"] });
  });
});
