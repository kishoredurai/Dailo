import "server-only";
import { sendNotification, setVapidDetails, WebPushError } from "web-push";

/** Read by public/sw.js. */
export type PushPayload = { title: string; body: string; url?: string; tag?: string };
export type PushTarget = { endpoint: string; p256dh: string; auth: string };
/** "expired" means the browser dropped the subscription, so its row should be deleted. */
export type PushResult = "sent" | "expired" | "failed";

/** Reminders that can't be delivered within this time (phone off, no signal) are dropped. */
const TTL_SECONDS = 4 * 60 * 60;

export function isPushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}

/** The key browsers subscribe with. Passed down from the server so builds don't need it inlined. */
export function vapidPublicKey(): string | null {
  return isPushConfigured() ? process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY! : null;
}

let vapidReady = false;

export async function sendPush(target: PushTarget, payload: PushPayload, topic?: string): Promise<PushResult> {
  if (!isPushConfigured()) throw new Error("Web push needs NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT.");
  if (!vapidReady) {
    setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
    vapidReady = true;
  }

  try {
    await sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(payload),
      // A newer message with the same topic replaces an undelivered older one.
      { TTL: TTL_SECONDS, urgency: "normal", timeout: 10_000, ...(topic && { topic }) },
    );
    return "sent";
  } catch (error) {
    if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) return "expired";
    console.error("Push delivery failed:", error instanceof WebPushError ? `HTTP ${error.statusCode} ${error.body}` : error);
    return "failed";
  }
}
