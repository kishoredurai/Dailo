import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { appSettings, users } from "@/db/schema";
import { getAuth } from "@/lib/auth";
import { signupsOpen } from "@/lib/signups";
import * as factories from "@/test/factories";

const CLOSED = { body: { code: "SIGNUP_CLOSED", message: "Sign-ups are closed. Ask an admin to add you." } };

function signUp(email: string) {
  return getAuth().api.signUpEmail({ body: { name: "New Person", email, password: "a long enough password" } });
}

async function closeSignups() {
  await db.insert(appSettings).values({ signupEnabled: false });
}

async function roles() {
  return db.select({ email: users.email, role: users.role }).from(users).orderBy(users.createdAt);
}

describe("creating an account", () => {
  it("makes the very first account an admin, even with sign-ups closed, and later ones regular users", async () => {
    await closeSignups();
    expect(await signupsOpen()).toBe(true);

    await signUp("first@example.test");
    await expect(signUp("second@example.test")).rejects.toMatchObject(CLOSED);
    await db.delete(appSettings);
    await signUp("third@example.test");

    expect(await roles()).toEqual([
      { email: "first@example.test", role: "admin" },
      { email: "third@example.test", role: "user" },
    ]);
  });

  it("is refused while sign-ups are closed, without revealing which emails have accounts", async () => {
    await factories.createUser({ email: "taken@example.test" });
    await closeSignups();

    await expect(signUp("new@example.test")).rejects.toMatchObject(CLOSED);
    await expect(signUp("taken@example.test")).rejects.toMatchObject(CLOSED);
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(1);
  });

  it("is refused for other ways in too, such as a first GitHub or Google sign-in", async () => {
    await factories.createUser();
    await closeSignups();
    const context = await getAuth().$context;

    await expect(
      context.internalAdapter.createUser(
        { name: "From GitHub", email: "gh@example.test" },
        { method: "oauth", oauth: { providerId: "github" } },
      ),
    ).rejects.toMatchObject(CLOSED);
    expect(await db.select({ id: users.id }).from(users)).toHaveLength(1);
  });

  it("works for everyone while sign-ups are open", async () => {
    await factories.createUser();

    await signUp("new@example.test");
    expect(await roles()).toEqual([expect.anything(), { email: "new@example.test", role: "user" }]);
  });
});
