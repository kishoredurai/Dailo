"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { userAvatars, users } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { avatarPath, imageType, MAX_AVATAR_BYTES } from "@/lib/avatars";
import { canonicalTimeZone } from "@/lib/dates";
import { displayNameSchema, timeZoneSchema } from "@/lib/profile";
import { requireUser } from "@/lib/session";

export async function updateDisplayName(name: string): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = displayNameSchema.safeParse(name);
  if (!parsed.success) return fail(parsed.error.issues[0].message);

  await db.update(users).set({ name: parsed.data }).where(eq(users.id, user.id));
  refresh();
  return ok();
}

export async function updateTimeZone(timezone: string): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = timeZoneSchema.safeParse(timezone);
  if (!parsed.success) return fail(parsed.error.issues[0].message);

  await db
    .update(users)
    .set({ timezone: canonicalTimeZone(parsed.data) ?? parsed.data })
    .where(eq(users.id, user.id));
  refresh();
  return ok();
}

/** Expects `photo` in the form data, already cropped and scaled down by the profile form. */
export async function uploadProfilePhoto(formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const photo = formData.get("photo");
  if (!(photo instanceof Blob) || photo.size === 0) return fail("Pick a photo.");
  if (photo.size > MAX_AVATAR_BYTES) return fail("That photo is too big. Try another one.");
  const data = Buffer.from(await photo.arrayBuffer());
  const contentType = imageType(data);
  if (!contentType) return fail("Use a JPG, PNG or WebP photo.");

  const updatedAt = new Date();
  await db.transaction(async (tx) => {
    await tx
      .insert(userAvatars)
      .values({ userId: user.id, contentType, data, updatedAt })
      .onConflictDoUpdate({ target: userAvatars.userId, set: { contentType, data, updatedAt } });
    await tx
      .update(users)
      .set({ image: avatarPath(user.id, updatedAt) })
      .where(eq(users.id, user.id));
  });
  refresh();
  return ok();
}

/** Also clears a photo that came from Google, GitHub or the SSO provider. */
export async function removeProfilePhoto(): Promise<ActionResult> {
  const user = await requireUser();
  await db.transaction(async (tx) => {
    await tx.delete(userAvatars).where(eq(userAvatars.userId, user.id));
    await tx.update(users).set({ image: null }).where(eq(users.id, user.id));
  });
  refresh();
  return ok();
}
