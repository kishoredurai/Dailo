/** Ways Dailo turns a sign-in away, with the code Better Auth reports and what to tell the person. */
export const SIGNUP_CLOSED = { code: "SIGNUP_CLOSED", message: "Sign-ups are closed. Ask an admin to add you." } as const;
export const ACCOUNT_DISABLED = {
  code: "BANNED_USER",
  message: "This account is disabled. Ask an admin to turn it back on.",
} as const;
