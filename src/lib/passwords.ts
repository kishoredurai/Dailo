import { z } from "zod";

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export const newPasswordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`)
  .max(MAX_PASSWORD_LENGTH, `Use at most ${MAX_PASSWORD_LENGTH} characters.`);

export type PasswordFieldName = "currentPassword" | "newPassword" | "confirmPassword";
export type PasswordErrors = Partial<Record<PasswordFieldName, string>>;

/** What the password forms check before asking the server. Pass `currentPassword` when changing one. */
export function checkNewPassword({
  currentPassword,
  newPassword,
  confirmPassword,
}: {
  currentPassword?: string;
  newPassword: string;
  confirmPassword: string;
}): PasswordErrors {
  const parsed = newPasswordSchema.safeParse(newPassword);
  if (!parsed.success) return { newPassword: parsed.error.issues[0].message };
  if (newPassword === currentPassword) return { newPassword: "That's your current password. Choose a new one." };
  if (confirmPassword !== newPassword) return { confirmPassword: "The passwords don't match." };
  return {};
}
