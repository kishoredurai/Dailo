import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { pushSubscriptions, users } from "@/db/schema";
import { decryptJson } from "@/lib/crypto";
import { type AlertConfig, maskUrl } from "@/lib/reminders";

export type PushDevice = { id: string; label: string; endpoint: string; createdAt: string };

export type SettingsData = {
  reminderEnabled: boolean;
  reminderTime: string;
  timezone: string;
  lastReminderSentAt: string | null;
  devices: PushDevice[];
  telegramChatId: string | null;
  /** The saved webhook, masked; the full URL never leaves the server. */
  webhookPreview: string | null;
  /** Saved alert settings no longer decrypt, e.g. because ENCRYPTION_SECRET changed. */
  alertConfigUnreadable: boolean;
};

/** Values that no longer decrypt count as unset, so a rotated key can't break reminders. */
export function readAlertConfig(userId: string, encrypted: string | null): { config: AlertConfig; unreadable: boolean } {
  if (!encrypted) return { config: {}, unreadable: false };
  try {
    return { config: decryptJson<AlertConfig>(encrypted, userId), unreadable: false };
  } catch {
    return { config: {}, unreadable: true };
  }
}

export async function getSettings(userId: string): Promise<SettingsData> {
  const [[user], devices] = await Promise.all([
    db
      .select({
        reminderEnabled: users.reminderEnabled,
        reminderTime: users.reminderTime,
        timezone: users.timezone,
        lastReminderSentAt: users.lastReminderSentAt,
        encryptedAlertConfig: users.encryptedAlertConfig,
      })
      .from(users)
      .where(eq(users.id, userId)),
    db
      .select({
        id: pushSubscriptions.id,
        label: pushSubscriptions.deviceLabel,
        endpoint: pushSubscriptions.endpoint,
        createdAt: pushSubscriptions.createdAt,
      })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId))
      .orderBy(asc(pushSubscriptions.createdAt)),
  ]);
  const { config, unreadable } = readAlertConfig(userId, user.encryptedAlertConfig);

  return {
    reminderEnabled: user.reminderEnabled,
    reminderTime: user.reminderTime,
    timezone: user.timezone,
    lastReminderSentAt: user.lastReminderSentAt?.toISOString() ?? null,
    devices: devices.map((device) => ({
      ...device,
      label: device.label ?? "Unknown device",
      createdAt: device.createdAt.toISOString(),
    })),
    telegramChatId: config.telegramChatId ?? null,
    webhookPreview: config.webhookUrl ? maskUrl(config.webhookUrl) : null,
    alertConfigUnreadable: unreadable,
  };
}
