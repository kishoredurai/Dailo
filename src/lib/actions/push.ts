"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { isPushConfigured, sendPush } from "@/lib/push";
import { type PushSubscriptionInput, pushSubscriptionSchema } from "@/lib/reminders";
import { requireUser } from "@/lib/session";

const idSchema = z.uuid();
const labelSchema = z.string().trim().min(1).max(80).catch("Unknown device");
const NOT_FOUND = "That device is no longer connected.";

/**
 * Stores this browser's subscription. An endpoint belongs to one browser profile, so if it
 * was saved under another account (a shared computer), it moves to whoever subscribed last.
 */
export async function savePushSubscription(
  subscription: PushSubscriptionInput,
  deviceLabel: string,
): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  if (!isPushConfigured()) return fail("Push notifications aren't set up on this server.");
  const parsed = pushSubscriptionSchema.safeParse(subscription);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "This browser's subscription isn't valid.");

  const { endpoint, keys } = parsed.data;
  const values = { userId: user.id, p256dh: keys.p256dh, auth: keys.auth, deviceLabel: labelSchema.parse(deviceLabel) };
  const [row] = await db
    .insert(pushSubscriptions)
    .values({ endpoint, ...values })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values })
    .returning({ id: pushSubscriptions.id });
  refresh();
  return ok({ id: row.id });
}

export async function removePushSubscription(id: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);

  const deleted = await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.userId, user.id)))
    .returning({ id: pushSubscriptions.id });
  if (deleted.length === 0) return fail(NOT_FOUND);
  refresh();
  return ok();
}

export async function sendTestPush(id: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);
  const [device] = await db
    .select()
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.userId, user.id)));
  if (!device) return fail(NOT_FOUND);

  const result = await sendPush(device, {
    title: "✅ Reminders are on",
    body: "This is how your daily check-in will look. Tap it to log work.",
    url: "/#log",
    tag: "test",
  });
  if (result === "expired") {
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, device.id));
    refresh();
    return fail("This device's subscription expired. Turn reminders on again to reconnect it.");
  }
  if (result === "failed") return fail("The push service didn't accept the notification. Try again in a moment.");
  return ok();
}
