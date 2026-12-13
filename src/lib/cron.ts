import "server-only";
import { timingSafeEqual } from "node:crypto";

/** Vercel Cron, QStash (forwarded header) and the compose cron service send "Authorization: Bearer $CRON_SECRET". */
export function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
