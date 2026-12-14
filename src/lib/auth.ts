import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { createAccessControl } from "better-auth/plugins/access";
import { admin } from "better-auth/plugins/admin";
import { defaultStatements } from "better-auth/plugins/admin/access";
import { z } from "zod";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { ACCOUNT_DISABLED, SIGNUP_CLOSED } from "@/lib/auth-errors";
import { getEnabledSocialProviders } from "@/lib/auth-providers";
import { DEFAULT_TIMEZONE, isValidTimeZone } from "@/lib/dates";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/passwords";
import { hasNoAccounts, signupsOpen } from "@/lib/signups";

// Admins manage accounts but can't impersonate anyone, so they never see what other people log.
const ac = createAccessControl(defaultStatements);
const roles = {
  user: ac.newRole({ user: [], session: [] }),
  admin: ac.newRole({
    user: ["create", "list", "get", "update", "set-email", "set-role", "ban", "delete", "set-password"],
    session: ["list", "revoke"],
  }),
};

const signupClosed = () => new APIError("FORBIDDEN", { ...SIGNUP_CLOSED });

function createAuth() {
  const enabled = getEnabledSocialProviders();

  return betterAuth({
    appName: "Dailo",
    baseURL: process.env.APP_URL,
    secret: process.env.AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema, usePlural: true }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
    },
    socialProviders: {
      ...(enabled.includes("github") && {
        github: {
          clientId: process.env.GITHUB_CLIENT_ID!,
          clientSecret: process.env.GITHUB_CLIENT_SECRET!,
        },
      }),
      ...(enabled.includes("google") && {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID!,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        },
      }),
    },
    account: {
      // People connect GitHub or Google from their Profile while signed in, whatever email those accounts use.
      accountLinking: { allowDifferentEmails: true },
    },
    user: {
      additionalFields: {
        timezone: {
          type: "string",
          required: false,
          defaultValue: DEFAULT_TIMEZONE,
          input: true,
          validator: { input: z.string().refine(isValidTimeZone, "Unknown time zone") },
        },
      },
    },
    disabledPaths: ["/admin/impersonate-user", "/admin/stop-impersonating"],
    hooks: {
      // Runs first, so a closed sign-up doesn't reveal which emails already have accounts.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-up/email" && !(await signupsOpen())) throw signupClosed();
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // Every way in, including GitHub and Google. Admins can add people even while sign-ups are closed.
          async before(user, ctx) {
            if (await hasNoAccounts()) return { data: { role: "admin" } };
            if (ctx?.path !== "/admin/create-user" && !(await signupsOpen())) throw signupClosed();
          },
        },
      },
    },
    advanced: {
      database: { generateId: "uuid" },
    },
    telemetry: { enabled: false },
    plugins: [
      admin({ ac, roles, bannedUserMessage: ACCOUNT_DISABLED.message }),
      // Must stay last: lets auth.api calls in Server Actions set cookies.
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let instance: Auth | undefined;

/** Created on first use rather than at import, so builds don't need AUTH_SECRET or APP_URL. */
export function getAuth(): Auth {
  return (instance ??= createAuth());
}
