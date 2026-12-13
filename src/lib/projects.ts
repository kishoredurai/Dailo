import { z } from "zod";

export const PROJECT_COLORS = [
  { name: "Blue", hex: "#3b82f6" },
  { name: "Indigo", hex: "#6366f1" },
  { name: "Violet", hex: "#8b5cf6" },
  { name: "Fuchsia", hex: "#d946ef" },
  { name: "Pink", hex: "#ec4899" },
  { name: "Rose", hex: "#f43f5e" },
  { name: "Orange", hex: "#f97316" },
  { name: "Amber", hex: "#f59e0b" },
  { name: "Lime", hex: "#84cc16" },
  { name: "Emerald", hex: "#10b981" },
  { name: "Teal", hex: "#14b8a6" },
  { name: "Cyan", hex: "#06b6d4" },
  { name: "Slate", hex: "#64748b" },
] as const;

export const DEFAULT_PROJECT_COLOR = "#3b82f6";
export const PROJECT_NAME_MAX = 60;

/** The handle used to reference a project in quick entry: "Client Portal" → "client-portal". */
export function projectSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

export const projectInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the project a name.")
    .max(PROJECT_NAME_MAX, `Keep it under ${PROJECT_NAME_MAX} characters.`)
    .refine((name) => projectSlug(name) !== "", "Use at least one letter or number."),
  colorHex: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i, "Pick a valid color.")
    .transform((hex) => hex.toLowerCase()),
});

export type ProjectInput = z.input<typeof projectInputSchema>;
