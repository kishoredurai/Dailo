import "server-only";
import { lookup } from "node:dns";
import { request } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { cacheLife } from "next/cache";
import { isPublicAddress } from "@/lib/net";

/** A delivery failure whose message is safe to show to the user. */
export class AlertError extends Error {}

export type AlertMessage = { text: string; url: string };

const TIMEOUT_MS = 10_000;

export function isTelegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN);
}

async function fetchBotUsername(): Promise<string> {
  "use cache";
  cacheLife("days");
  const response = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getMe`, {
    signal: AbortSignal.timeout(5_000),
  });
  const body = (await response.json()) as { ok?: boolean; result?: { username?: string } };
  if (!body.ok || !body.result?.username) throw new Error("Telegram getMe failed");
  return body.result.username;
}

/** The bot's @username for the setup instructions; failures aren't cached, so they're retried. */
export async function telegramBotUsername(): Promise<string | null> {
  if (!isTelegramConfigured()) return null;
  return fetchBotUsername().catch(() => null);
}

const TELEGRAM_ERRORS: [RegExp, string][] = [
  [/chat not found/i, "Telegram couldn't find that chat. Press Start in the bot's chat, then check the chat ID."],
  [/blocked|deactivated|kicked/i, "The bot isn't allowed to message that chat. Unblock it or press Start again."],
  [/unauthorized/i, "The server's Telegram bot token was rejected."],
];

export async function sendTelegram(chatId: string, message: AlertMessage): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new AlertError("Telegram isn't set up on this server.");
  // Telegram only accepts public https links on buttons; local URLs go in the text instead.
  const button = message.url.startsWith("https://");

  let response: Response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: button ? message.text : `${message.text}\n${message.url}`,
        link_preview_options: { is_disabled: true },
        ...(button && { reply_markup: { inline_keyboard: [[{ text: "Log work", url: message.url }]] } }),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new AlertError("Couldn't reach Telegram. Try again in a moment.");
  }
  const body = (await response.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
  if (body?.ok) return;
  const description = body?.description ?? `HTTP ${response.status}`;
  throw new AlertError(TELEGRAM_ERRORS.find(([pattern]) => pattern.test(description))?.[1] ?? `Telegram said: ${description}`);
}

/** Resolves like dns.lookup but refuses private addresses, checked on the connection actually made. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, []);
    if (addresses.length === 0 || addresses.some((entry) => !isPublicAddress(entry.address))) {
      return callback(Object.assign(new Error(`${hostname} resolves to a private address`), { code: "EPRIVATE" }), []);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** POSTs JSON to a user-supplied URL without following redirects or reaching private networks. */
export async function sendWebhook(url: string, payload: Record<string, unknown>): Promise<void> {
  const target = new URL(url);
  if (target.protocol !== "https:") throw new AlertError("Webhook URLs must start with https://.");
  const host = target.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) throw new AlertError("That URL points to a private network address.");

  const body = JSON.stringify(payload);
  const status = await new Promise<number>((resolve, reject) => {
    const req = request(
      target,
      {
        method: "POST",
        headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body), "user-agent": "Dailo-Reminders/1.0" },
        lookup: publicLookup,
        timeout: TIMEOUT_MS,
      },
      (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    req.on("error", reject);
    req.end(body);
  }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EPRIVATE") throw new AlertError("That URL points to a private network address.");
    if (error.code === "ETIMEDOUT") throw new AlertError("The webhook didn't answer within 10 seconds.");
    if (error.code === "ENOTFOUND") throw new AlertError(`Couldn't find ${target.host}. Check the URL.`);
    throw new AlertError(`Couldn't reach the webhook (${error.code ?? error.message}).`);
  });

  if (status < 200 || status >= 300) throw new AlertError(`The webhook answered with HTTP ${status}.`);
}
