import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendNotification, WebPushError } from "web-push";
import { db } from "@/db";
import { pushSubscriptions, users } from "@/db/schema";
import { AlertError, sendTelegram, sendWebhook } from "@/lib/alerts";
import { encryptJson } from "@/lib/crypto";
import { dispatchReminders } from "@/lib/reminder-dispatch";
import { REMINDER_BODY, REMINDER_TEXT, REMINDER_TITLE, type AlertConfig } from "@/lib/reminders";
import * as factories from "@/test/factories";

vi.mock("@/lib/alerts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/alerts")>()),
  sendTelegram: vi.fn(async () => {}),
  sendWebhook: vi.fn(async () => {}),
}));

// 20:30 in Asia/Kolkata: the default reminder time and zone.
const DUE = new Date("2026-12-13T15:00:00Z");
const WEBHOOK = "https://hooks.slack.com/services/T000/B000/secretToken42";

async function setAlertConfig(userId: string, config: AlertConfig) {
  await db
    .update(users)
    .set({ encryptedAlertConfig: encryptJson(config, userId) })
    .where(eq(users.id, userId));
}

beforeEach(() => {
  vi.stubEnv("APP_URL", "https://dailo.example");
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test-token");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("dispatchReminders", () => {
  it("reminds due users on every device and channel they set up", async () => {
    const user = await factories.createUser();
    await factories.createPushSubscription(user.id);
    await factories.createPushSubscription(user.id);
    await setAlertConfig(user.id, { telegramChatId: "123456789", webhookUrl: WEBHOOK });
    const alreadyLogged = await factories.createUser();
    await factories.createPushSubscription(alreadyLogged.id);
    await factories.createWorkLog(alreadyLogged.id, { workDate: "2026-12-13" });

    const summary = await dispatchReminders(DUE);

    expect(summary).toEqual({
      reminded: 1,
      push: { sent: 2, expired: 0, failed: 0 },
      telegram: { sent: 1, failed: 0 },
      webhook: { sent: 1, failed: 0 },
    });
    expect(sendNotification).toHaveBeenCalledTimes(2);
    const [, payload, options] = vi.mocked(sendNotification).mock.calls[0];
    expect(JSON.parse(payload as string)).toEqual({
      title: REMINDER_TITLE,
      body: REMINDER_BODY,
      url: "/#log",
      tag: "daily-reminder",
    });
    expect(options).toMatchObject({ topic: "daily-reminder" });
    expect(sendTelegram).toHaveBeenCalledWith("123456789", { text: REMINDER_TEXT, url: "https://dailo.example/#log" });
    expect(sendWebhook).toHaveBeenCalledWith(WEBHOOK, {
      event: "daily_reminder",
      text: REMINDER_TEXT,
      content: REMINDER_TEXT,
      url: "https://dailo.example/#log",
      date: "2026-12-13",
    });
  });

  it("removes expired devices and keeps going when a channel fails", async () => {
    const user = await factories.createUser();
    const gone = await factories.createPushSubscription(user.id);
    const working = await factories.createPushSubscription(user.id);
    await setAlertConfig(user.id, { telegramChatId: "123456789", webhookUrl: WEBHOOK });
    vi.mocked(sendNotification).mockImplementation(async (target) => {
      if (target.endpoint === gone.endpoint) throw new WebPushError("Gone", 410, {}, "", gone.endpoint);
      return { statusCode: 201, body: "", headers: {} };
    });
    vi.mocked(sendTelegram).mockRejectedValueOnce(new AlertError("Bot was blocked"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const summary = await dispatchReminders(DUE);

    expect(summary).toMatchObject({
      push: { sent: 1, expired: 1, failed: 0 },
      telegram: { sent: 0, failed: 1 },
      webhook: { sent: 1, failed: 0 },
    });
    expect((await db.select().from(pushSubscriptions)).map((row) => row.id)).toEqual([working.id]);
  });

  it("skips Telegram when the server has no bot token", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    const user = await factories.createUser();
    await setAlertConfig(user.id, { telegramChatId: "123456789" });

    expect(await dispatchReminders(DUE)).toMatchObject({ reminded: 1, telegram: { sent: 0, failed: 0 } });
    expect(sendTelegram).not.toHaveBeenCalled();
  });

  it("sends nothing when nobody is due", async () => {
    const user = await factories.createUser({ reminderEnabled: false });
    await factories.createPushSubscription(user.id);

    expect(await dispatchReminders(DUE)).toMatchObject({ reminded: 0, push: { sent: 0 } });
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
