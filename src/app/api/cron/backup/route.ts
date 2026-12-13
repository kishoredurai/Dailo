import { backupAllUsers } from "@/lib/backup/run";
import { isAuthorizedCron } from "@/lib/cron";

export const maxDuration = 300;

/** Nightly: backs up every user who set up a destination. */
async function handle(request: Request) {
  if (!isAuthorizedCron(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json(await backupAllUsers());
}

export const GET = handle;
export const POST = handle;
