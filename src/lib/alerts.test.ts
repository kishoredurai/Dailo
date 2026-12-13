import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertError, sendTelegram, sendWebhook } from "@/lib/alerts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("sendWebhook", () => {
  it("refuses private and loopback targets, including names that resolve to them", async () => {
    for (const url of [
      "https://127.0.0.1/hook",
      "https://10.0.0.8/hook",
      "https://[::1]/hook",
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/hook",
    ]) {
      await expect(sendWebhook(url, { text: "hi" })).rejects.toThrow("private network address");
    }
  });

  it("refuses plain http", async () => {
    await expect(sendWebhook("http://example.com/hook", { text: "hi" })).rejects.toBeInstanceOf(AlertError);
  });
});

describe("sendTelegram", () => {
  const message = { text: "Log your work", url: "https://dailo.example/#log" };

  function stubTelegram(status: number, body: unknown) {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("posts the message with a Log work button for https links", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:abc");
    const fetchMock = stubTelegram(200, { ok: true });

    await sendTelegram("42424242", message);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.telegram.org/bot123:abc/sendMessage");
    expect(JSON.parse(init.body as string)).toMatchObject({
      chat_id: "42424242",
      text: "Log your work",
      reply_markup: { inline_keyboard: [[{ text: "Log work", url: message.url }]] },
    });
  });

  it("puts local links in the text, since Telegram rejects them on buttons", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:abc");
    const fetchMock = stubTelegram(200, { ok: true });

    await sendTelegram("42424242", { text: "Log your work", url: "http://localhost:3000/#log" });

    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.text).toBe("Log your work\nhttp://localhost:3000/#log");
    expect(body.reply_markup).toBeUndefined();
  });

  it("turns Telegram errors into advice", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:abc");
    stubTelegram(400, { ok: false, description: "Bad Request: chat not found" });
    await expect(sendTelegram("1", message)).rejects.toThrow("Press Start");

    stubTelegram(403, { ok: false, description: "Forbidden: bot was blocked by the user" });
    await expect(sendTelegram("1", message)).rejects.toThrow("Unblock");
  });

  it("fails clearly without a bot token", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");

    await expect(sendTelegram("1", message)).rejects.toThrow("Telegram isn't set up");
  });
});
