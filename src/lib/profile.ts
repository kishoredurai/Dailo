import { z } from "zod";
import { isValidTimeZone } from "@/lib/dates";

export const MAX_NAME_LENGTH = 100;

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(MAX_NAME_LENGTH, `Use at most ${MAX_NAME_LENGTH} characters.`);

export const timeZoneSchema = z.string().refine(isValidTimeZone, "Pick a time zone from the list");
