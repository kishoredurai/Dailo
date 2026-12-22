import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { appSettings, users } from "@/db/schema";
import { getAuth } from "@/lib/auth";
import { signupsOpen } from "@/lib/signups";
import { signInWithGoogle } from "@/test/auth";
import * as factories from "@/test/factories";

const CLOSED = { body: { code: "SIGNUP_CLOSED", message: "Sign-ups are closed. Ask the admin to add you." } };

async function closeSignups() {
  await db.insert(appSettings).values({ signupEnabled: false });
}

async function people() {
  return db.select({ email: users.email, role: users.role }).from(users).orderBy(users.createdAt);
}

function post(path: string, body: object) {
  return getAuth().handler(
    new Request(`${process.env.APP_URL}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: process.env.APP_URL! },
      body: JSON.stringify(body),
    }),
  );
}

describe("joining Dailo", () => {
  it("is open until the admin closes it", async () => {
    expect(await signupsOpen()).toBe(true);
    await closeSignups();
    expect(await signupsOpen()).toBe(false);
  });

  it("happens with a first Google sign-in, which makes a regular user even when nobody else has joined", async () => {
    const joined = await signInWithGoogle("first@example.test");

    expect(joined.data?.user).toMatchObject({ email: "first@example.test" });
    expect(await people()).toEqual([{ email: "first@example.test", role: "user" }]);
  });

  it("is refused while sign-ups are closed", async () => {
    await factories.createUser();
    await closeSignups();

    await expect(signInWithGoogle("new@example.test")).rejects.toMatchObject(CLOSED);
    expect(await people()).toHaveLength(1);
  });

  it("doesn't stop people who already joined from signing in after sign-ups close", async () => {
    const joined = await signInWithGoogle("member@example.test");
    await closeSignups();

    expect((await signInWithGoogle("member@example.test")).data?.user.id).toBe(joined.data?.user.id);
  });

  it("can't happen with an email and password, and nobody signs in with one or sets one over HTTP", async () => {
    const attempts = [
      post("/sign-up/email", { name: "Mallory", email: "mallory@example.test", password: "a long enough password" }),
      post("/sign-in/email", { email: "admin@example.test", password: "a long enough password" }),
      post("/change-password", { currentPassword: "old password", newPassword: "a long enough password" }),
      post("/request-password-reset", { email: "mallory@example.test" }),
      post("/reset-password", { token: "token", newPassword: "a long enough password" }),
    ];
    for (const response of await Promise.all(attempts)) expect(response.status).toBe(404);
    expect(await people()).toEqual([]);
  });
});
