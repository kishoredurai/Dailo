import "server-only";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { isTelegramConfigured, sendTelegram, sendWebhook } from "@/lib/alerts";
import { isPushConfigured, sendPush } from "@/lib/push";
import { claimDueReminders } from "@/lib/queries/reminders";
import { readAlertConfig } from "@/lib/queries/settings";
import { REMINDER_BODY, REMINDER_TEXT, REMINDER_TITLE } from "@/lib/reminders";

export type DispatchSummary = {
  reminded: number;
  push: { sent: number; expired: number; failed: number };
  telegram: { sent: number; failed: number };
  webhook: { sent: number; failed: number };
};

const TOPIC = "daily-reminder";

/** Sends today's reminder to every due user on all of their channels. Called by the cron route. */
export async function dispatchReminders(now: Date = new Date()): Promise<DispatchSummary> {
  const summary: DispatchSummary = {
    reminded: 0,
    push: { sent: 0, expired: 0, failed: 0 },
    telegram: { sent: 0, failed: 0 },
    webhook: { sent: 0, failed: 0 },
  };
  const claimed = await claimDueReminders(now);
  summary.reminded = claimed.length;
  if (claimed.length === 0) return summary;

  const devices = isPushConfigured()
    ? await db
        .select()
        .from(pushSubscriptions)
        .where(
          inArray(
            pushSubscriptions.userId,
            claimed.map((user) => user.id),
          ),
        )
    : [];
  const link = `${process.env.APP_URL ?? ""}/#log`;
  const expired: string[] = [];

  const count = (channel: "telegram" | "webhook", userId: string) => ({
    sent: () => {
      summary[channel].sent += 1;
    },
    failed: (error: unknown) => {
      summary[channel].failed += 1;
      console.error(`Reminder via ${channel} failed for user ${userId}:`, error instanceof Error ? error.message : error);
    },
  });

  await Promise.all(
    claimed.map(async (user) => {
      const { config } = readAlertConfig(user.id, user.encryptedAlertConfig);
      const deliveries: Promise<void>[] = devices
        .filter((device) => device.userId === user.id)
        .map(async (device) => {
          const result = await sendPush(device, { title: REMINDER_TITLE, body: REMINDER_BODY, url: "/#log", tag: TOPIC }, TOPIC);
          summary.push[result] += 1;
          if (result === "expired") expired.push(device.id);
        });

      if (config.telegramChatId && isTelegramConfigured()) {
        const { sent, failed } = count("telegram", user.id);
        deliveries.push(sendTelegram(config.telegramChatId, { text: REMINDER_TEXT, url: link }).then(sent, failed));
      }
      if (config.webhookUrl) {
        const { sent, failed } = count("webhook", user.id);
        deliveries.push(
          sendWebhook(config.webhookUrl, {
            event: "daily_reminder",
            text: REMINDER_TEXT,
            content: REMINDER_TEXT,
            url: link,
            date: user.localDate,
          }).then(sent, failed),
        );
      }
      await Promise.all(deliveries);
    }),
  );

  if (expired.length > 0) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, expired));
  return summary;
}
