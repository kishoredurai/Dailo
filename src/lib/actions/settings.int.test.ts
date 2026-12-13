import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { users } from "@/db/schema";
import { saveTelegramChat, saveWebhook, sendTestAlert, updateReminderSettings } from "@/lib/actions/settings";
import { AlertError, sendTelegram, sendWebhook } from "@/lib/alerts";
import { decryptJson } from "@/lib/crypto";
import { getSettings } from "@/lib/queries/settings";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";

vi.mock("@/lib/alerts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/alerts")>()),
  sendTelegram: vi.fn(),
  sendWebhook: vi.fn(),
}));

const WEBHOOK = "https://hooks.slack.com/services/T000/B000/secretToken42";

async function userRow(id: string) {
  const [row] = await db.select().from(users).where(eq(users.id, id));
  return row;
}

beforeEach(() => {
  vi.unstubAllEnvs();
});

describe("updateReminderSettings", () => {
  it("saves the schedule and stores time zone aliases under their current name", async () => {
    const user = await factories.createUser();
    signInAs(user);

    const result = await updateReminderSettings({ reminderEnabled: false, reminderTime: "18:45", timezone: "Asia/Calcutta" });

    expect(result.ok).toBe(true);
    expect(await userRow(user.id)).toMatchObject({ reminderEnabled: false, reminderTime: "18:45", timezone: "Asia/Kolkata" });
  });

  it("rejects malformed times and unknown zones without saving", async () => {
    const user = await factories.createUser();
    signInAs(user);

    const badTime = await updateReminderSettings({ reminderEnabled: true, reminderTime: "25:00", timezone: "UTC" });
    const badZone = await updateReminderSettings({ reminderEnabled: true, reminderTime: "09:00", timezone: "Mars/Base" });

    expect(badTime).toMatchObject({ ok: false, fieldErrors: { reminderTime: [expect.any(String)] } });
    expect(badZone).toMatchObject({ ok: false, fieldErrors: { timezone: [expect.any(String)] } });
    expect(await userRow(user.id)).toMatchObject({ reminderEnabled: true, reminderTime: "20:30", timezone: "Asia/Kolkata" });
  });

  it("only changes the signed-in user", async () => {
    const alice = await factories.createUser();
    const bob = await factories.createUser();
    signInAs(alice);

    await updateReminderSettings({ reminderEnabled: true, reminderTime: "07:00", timezone: "Europe/Berlin" });

    expect(await userRow(bob.id)).toMatchObject({ reminderTime: "20:30", timezone: "Asia/Kolkata" });
  });
});

describe("alert channels", () => {
  it("stores the webhook encrypted and only ever shows it masked", async () => {
    const user = await factories.createUser();
    signInAs(user);

    expect(await saveWebhook(` ${WEBHOOK} `)).toEqual({ ok: true, data: null });

    const { encryptedAlertConfig } = await userRow(user.id);
    expect(encryptedAlertConfig).not.toContain("secretToken42");
    expect(decryptJson(encryptedAlertConfig!, user.id)).toEqual({ webhookUrl: WEBHOOK });
    const settings = await getSettings(user.id);
    expect(settings.webhookPreview).toBe("hooks.slack.com/…en42");
    expect(JSON.stringify(settings)).not.toContain("secretToken42");
  });

  it("rejects non-https webhooks", async () => {
    const user = await factories.createUser();
    signInAs(user);

    expect(await saveWebhook("http://example.com/hook")).toMatchObject({ ok: false });
    expect((await userRow(user.id)).encryptedAlertConfig).toBeNull();
  });

  it("keeps each channel when the other one changes, and clears the column when both are gone", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test-token");
    const user = await factories.createUser();
    signInAs(user);

    await saveWebhook(WEBHOOK);
    await saveTelegramChat("123456789");
    expect(decryptJson((await userRow(user.id)).encryptedAlertConfig!, user.id)).toEqual({
      webhookUrl: WEBHOOK,
      telegramChatId: "123456789",
    });

    await saveWebhook(null);
    expect(await getSettings(user.id)).toMatchObject({ telegramChatId: "123456789", webhookPreview: null });

    await saveTelegramChat(null);
    expect((await userRow(user.id)).encryptedAlertConfig).toBeNull();
  });

  it("refuses Telegram when the server has no bot token", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    const user = await factories.createUser();
    signInAs(user);

    expect(await saveTelegramChat("123456789")).toEqual({ ok: false, error: "Telegram isn't set up on this server." });
  });

  it("treats a config copied from another user as unreadable", async () => {
    const alice = await factories.createUser();
    const bob = await factories.createUser();
    signInAs(alice);
    await saveWebhook(WEBHOOK);
    const { encryptedAlertConfig } = await userRow(alice.id);

    await db.update(users).set({ encryptedAlertConfig }).where(eq(users.id, bob.id));

    expect(await getSettings(bob.id)).toMatchObject({ webhookPreview: null, alertConfigUnreadable: true });
  });
});

describe("sendTestAlert", () => {
  it("sends through the saved channel", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test-token");
    const user = await factories.createUser();
    signInAs(user);
    await saveTelegramChat("123456789");
    await saveWebhook(WEBHOOK);

    expect(await sendTestAlert("telegram")).toEqual({ ok: true, data: null });
    expect(await sendTestAlert("webhook")).toEqual({ ok: true, data: null });

    expect(sendTelegram).toHaveBeenCalledWith("123456789", expect.objectContaining({ text: expect.stringContaining("connected") }));
    expect(sendWebhook).toHaveBeenCalledWith(WEBHOOK, expect.objectContaining({ event: "test" }));
  });

  it("explains delivery failures and missing channels", async () => {
    const user = await factories.createUser();
    signInAs(user);
    await saveWebhook(WEBHOOK);
    vi.mocked(sendWebhook).mockRejectedValueOnce(new AlertError("The webhook answered with HTTP 404."));

    expect(await sendTestAlert("webhook")).toEqual({ ok: false, error: "The webhook answered with HTTP 404." });
    expect(await sendTestAlert("telegram")).toEqual({ ok: false, error: "Connect a Telegram chat first." });
  });
});
