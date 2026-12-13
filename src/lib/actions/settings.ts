"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { AlertError, isTelegramConfigured, sendTelegram, sendWebhook } from "@/lib/alerts";
import { encryptJson } from "@/lib/crypto";
import { canonicalTimeZone } from "@/lib/dates";
import { readAlertConfig } from "@/lib/queries/settings";
import {
  ALERT_CHANNELS,
  type AlertChannel,
  type AlertConfig,
  type ReminderSettingsInput,
  reminderSettingsSchema,
  telegramChatIdSchema,
  webhookUrlSchema,
} from "@/lib/reminders";
import { requireUser } from "@/lib/session";

const INVALID = "Please check your settings and try again.";

export async function updateReminderSettings(input: ReminderSettingsInput): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = reminderSettingsSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? INVALID, z.flattenError(parsed.error).fieldErrors);

  const { reminderEnabled, reminderTime, timezone } = parsed.data;
  await db
    .update(users)
    .set({ reminderEnabled, reminderTime, timezone: canonicalTimeZone(timezone) ?? timezone })
    .where(eq(users.id, user.id));
  refresh();
  return ok();
}

async function loadAlertConfig(userId: string): Promise<AlertConfig> {
  const [row] = await db
    .select({ encrypted: users.encryptedAlertConfig })
    .from(users)
    .where(eq(users.id, userId));
  return readAlertConfig(userId, row?.encrypted ?? null).config;
}

async function storeAlertConfig(userId: string, config: AlertConfig) {
  const hasChannel = Boolean(config.telegramChatId || config.webhookUrl);
  await db
    .update(users)
    .set({ encryptedAlertConfig: hasChannel ? encryptJson(config, userId) : null })
    .where(eq(users.id, userId));
}

/** Pass null to disconnect. */
export async function saveTelegramChat(chatId: string | null): Promise<ActionResult> {
  const user = await requireUser();
  if (!isTelegramConfigured()) return fail("Telegram isn't set up on this server.");
  const parsed = chatId === null ? null : telegramChatIdSchema.safeParse(chatId);
  if (parsed && !parsed.success) return fail(parsed.error.issues[0].message);

  const config = await loadAlertConfig(user.id);
  await storeAlertConfig(user.id, { ...config, telegramChatId: parsed?.data });
  refresh();
  return ok();
}

/** Pass null to disconnect. */
export async function saveWebhook(url: string | null): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = url === null ? null : webhookUrlSchema.safeParse(url);
  if (parsed && !parsed.success) return fail(parsed.error.issues[0].message);

  const config = await loadAlertConfig(user.id);
  await storeAlertConfig(user.id, { ...config, webhookUrl: parsed?.data });
  refresh();
  return ok();
}

export async function sendTestAlert(channel: AlertChannel): Promise<ActionResult> {
  const user = await requireUser();
  if (!ALERT_CHANNELS.includes(channel)) return fail(INVALID);
  const config = await loadAlertConfig(user.id);
  const text = "✅ Dailo reminders are connected. You'll get a nudge here on days you haven't logged any work.";
  const url = `${process.env.APP_URL ?? ""}/#log`;

  try {
    if (channel === "telegram") {
      if (!config.telegramChatId) return fail("Connect a Telegram chat first.");
      await sendTelegram(config.telegramChatId, { text, url });
    } else {
      if (!config.webhookUrl) return fail("Add a webhook URL first.");
      await sendWebhook(config.webhookUrl, { event: "test", text, content: text, url });
    }
  } catch (error) {
    if (error instanceof AlertError) return fail(error.message);
    throw error;
  }
  return ok();
}
