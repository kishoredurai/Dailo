import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { getSignInMethods } from "@/lib/queries/account";
import { continueWithGitHub, GITHUB_DONE, GITHUB_FAILED, signInWithGoogle } from "@/test/auth";
import * as factories from "@/test/factories";

const SIGNED_IN = { to: GITHUB_DONE, error: null };
const NOT_CONNECTED = { to: GITHUB_FAILED, error: "GITHUB_NOT_CONNECTED" };

async function joinWithGoogle(email: string) {
  const { data } = await signInWithGoogle(email);
  if (!data) throw new Error(`${email} couldn't join with Google.`);
  return data.user;
}

describe("signing in with GitHub", () => {
  it("never creates an account: everyone starts with Google", async () => {
    expect(await continueWithGitHub({ id: "gh-1", email: "new@example.test" })).toEqual({
      to: GITHUB_FAILED,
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
