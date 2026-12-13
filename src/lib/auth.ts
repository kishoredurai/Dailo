import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { z } from "zod";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { getEnabledSocialProviders } from "@/lib/auth-providers";
import { DEFAULT_TIMEZONE, isValidTimeZone } from "@/lib/dates";

function createAuth() {
  const enabled = getEnabledSocialProviders();

  return betterAuth({
    appName: "Dailo",
    baseURL: process.env.APP_URL,
    secret: process.env.AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema, usePlural: true }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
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
    advanced: {
      database: { generateId: "uuid" },
    },
    telemetry: { enabled: false },
    // Must stay last: lets auth.api calls in Server Actions set cookies.
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let instance: Auth | undefined;

/** Created on first use rather than at import, so builds don't need AUTH_SECRET or APP_URL. */
export function getAuth(): Auth {
  return (instance ??= createAuth());
}
