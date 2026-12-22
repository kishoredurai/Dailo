import "server-only";
import { betterAuth, type GenericEndpointContext } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { createAccessControl } from "better-auth/plugins/access";
import { admin } from "better-auth/plugins/admin";
import { defaultStatements } from "better-auth/plugins/admin/access";
import { z } from "zod";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { ACCOUNT_DISABLED, GITHUB_NOT_CONNECTED, GITHUB_SIGN_IN_OFF, SIGNUP_CLOSED } from "@/lib/auth-errors";
import { getConfiguredSocialProviders } from "@/lib/auth-providers";
import { DEFAULT_TIMEZONE, isValidTimeZone } from "@/lib/dates";
import { githubSignInOn } from "@/lib/github-sign-in";
import { signupsOpen } from "@/lib/signups";

// The ADMIN_EMAIL account is the only admin (see admin-account.ts), so the role can't be given
// away, and nobody has a password to set. Admins can't impersonate anyone either, so they never
// see what other people log.
const ac = createAccessControl(defaultStatements);
const roles = {
  user: ac.newRole({ user: [], session: [] }),
  admin: ac.newRole({
    user: ["create", "list", "get", "update", "set-email", "ban", "delete"],
    session: ["list", "revoke"],
  }),
};

const signupClosed = () => new APIError("FORBIDDEN", { ...SIGNUP_CLOSED });

/** Whether the request comes with a live session of this user, as when they connect GitHub on their Profile. */
async function isSignedInAs(ctx: GenericEndpointContext | null | undefined, userId: string) {
  if (!ctx) return false;
  const token = await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, ctx.context.secret);
  const current = token ? await ctx.context.internalAdapter.findSession(token) : null;
  return current?.session.userId === userId && current.session.expiresAt > new Date();
}

function createAuth() {
  const enabled = getConfiguredSocialProviders();

  return betterAuth({
    appName: "Dailo",
    baseURL: process.env.APP_URL,
    secret: process.env.AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema, usePlural: true }),
    // Everyone signs in with Google, the admin too.
    emailAndPassword: { enabled: false },
    socialProviders: {
      ...(enabled.includes("github") && {
        github: {
          clientId: process.env.GITHUB_CLIENT_ID!,
          clientSecret: process.env.GITHUB_CLIENT_SECRET!,
          // Accounts start with Google. GitHub only signs in people who connected it on their Profile.
          disableSignUp: true,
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
    disabledPaths: [
      "/sign-in/email",
      "/sign-up/email",
      "/change-password",
      "/request-password-reset",
      "/reset-password",
      "/admin/impersonate-user",
      "/admin/stop-impersonating",
    ],
    hooks: {
      // The admin turns GitHub on and off in Users. Without its keys GitHub isn't set up at all.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/social" && ctx.path !== "/link-social") return;
        if (ctx.body?.provider === "github" && !(await githubSignInOn())) {
          throw new APIError("FORBIDDEN", { ...GITHUB_SIGN_IN_OFF });
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // A first Google sign-in. The admin can add people even while sign-ups are closed.
          async before(user, ctx) {
            if (ctx?.path !== "/admin/create-user" && !(await signupsOpen())) throw signupClosed();
          },
        },
      },
      account: {
        create: {
          // Better Auth would also join GitHub to the account with the same email at sign-in. Only
          // connecting it while signed in counts, so every account's first sign-in is with Google.
          async before(account, ctx) {
            if (account.providerId === "github" && !(await isSignedInAs(ctx, account.userId))) {
              throw new APIError("FORBIDDEN", { ...GITHUB_NOT_CONNECTED });
            }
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
