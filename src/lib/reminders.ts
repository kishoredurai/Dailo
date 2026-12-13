import { z } from "zod";
import { isValidTimeZone } from "@/lib/dates";

export const REMINDER_TITLE = "📝 Daily Check-in";
export const REMINDER_BODY = "You haven't logged today's project or general work yet. Tap to add in 10 seconds.";
export const REMINDER_TEXT = `${REMINDER_TITLE}: ${REMINDER_BODY}`;

/** A reminder skipped by a missed cron run still goes out if this many minutes haven't passed. */
export const REMINDER_WINDOW_MINUTES = 120;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const reminderSettingsSchema = z.object({
  reminderEnabled: z.boolean(),
  reminderTime: z.string().regex(TIME_RE, "Pick a time like 20:30"),
  timezone: z.string().refine(isValidTimeZone, "Pick a time zone from the list"),
});
export type ReminderSettingsInput = z.input<typeof reminderSettingsSchema>;

export const telegramChatIdSchema = z
  .string()
  .trim()
  .regex(/^-?\d{5,20}$/, "A chat ID is a number, like 123456789");

export const webhookUrlSchema = z
  .string()
  .trim()
  .max(2048, "That URL is too long")
  .pipe(z.url({ protocol: /^https$/, error: "Use an https:// URL" }));

/** Stored encrypted in users.encrypted_alert_config. */
export type AlertConfig = { telegramChatId?: string; webhookUrl?: string };

export const ALERT_CHANNELS = ["telegram", "webhook"] as const;
export type AlertChannel = (typeof ALERT_CHANNELS)[number];

/** Hosts of the browsers' push services (Chrome, Edge, Firefox, Safari). */
const PUSH_SERVICE_HOST = /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

/** The server POSTs to subscription endpoints, so only real push services are accepted. */
export function isKnownPushService(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && PUSH_SERVICE_HOST.test(url.hostname);
  } catch {
    return false;
  }
}

export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .max(2048)
    .refine(isKnownPushService, "This browser's push service isn't supported."),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(256),
  }),
});
export type PushSubscriptionInput = z.input<typeof pushSubscriptionSchema>;

/** "hooks.slack.com/…/x9Zq": enough to recognize a saved webhook without exposing its secret path. */
export function maskUrl(value: string): string {
  try {
    const url = new URL(value);
    const rest = `${url.pathname}${url.search}`.replace(/\/+$/, "");
    return rest.length > 1 ? `${url.host}/…${rest.slice(-4)}` : url.host;
  } catch {
    return "a saved URL";
  }
}

/** "Chrome on Android", "Safari on iPhone": a label for the device list. */
export function describeDevice(userAgent: string, maxTouchPoints = 0): string {
  const browser = /Edg(e|A|iOS)?\//.test(userAgent)
    ? "Edge"
    : /OPR\/|Opera/.test(userAgent)
      ? "Opera"
      : /SamsungBrowser\//.test(userAgent)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS\//.test(userAgent)
          ? "Firefox"
          : /Chrome\/|CriOS\//.test(userAgent)
            ? "Chrome"
            : /Safari\//.test(userAgent)
              ? "Safari"
              : "Browser";
  const os = /iPhone/.test(userAgent)
    ? "iPhone"
    : /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
      ? "iPad"
      : /Android/.test(userAgent)
        ? "Android"
        : /CrOS/.test(userAgent)
          ? "ChromeOS"
          : /Macintosh|Mac OS X/.test(userAgent)
            ? "macOS"
            : /Windows/.test(userAgent)
              ? "Windows"
              : /Linux/.test(userAgent)
                ? "Linux"
                : null;
  return os ? `${browser} on ${os}` : browser;
}
