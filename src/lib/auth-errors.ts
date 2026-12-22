/** Ways Dailo turns a sign-in away, with the code Better Auth reports and what to tell the person. */
export const SIGNUP_CLOSED = { code: "SIGNUP_CLOSED", message: "Sign-ups are closed. Ask the admin to add you." } as const;
export const GITHUB_SIGN_IN_OFF = {
  code: "GITHUB_SIGN_IN_OFF",
  message: "Signing in with GitHub is turned off. Continue with Google instead.",
} as const;
export const GITHUB_NOT_CONNECTED = {
  code: "GITHUB_NOT_CONNECTED",
  message: "That GitHub account isn't connected to Dailo. Continue with Google, then connect GitHub on your Profile.",
} as const;
export const ACCOUNT_DISABLED = {
  code: "BANNED_USER",
  message: "This account is disabled. Ask the admin to turn it back on.",
} as const;
