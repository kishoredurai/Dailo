import { isAuthorizedCron } from "@/lib/cron";
import { dispatchReminders } from "@/lib/reminder-dispatch";

/** Runs every 15 minutes; each user gets at most one reminder per local day. */
async function handle(request: Request) {
  if (!isAuthorizedCron(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json(await dispatchReminders());
}

export const GET = handle;
export const POST = handle;
