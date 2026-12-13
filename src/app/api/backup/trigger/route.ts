import { BackupError, runBackup } from "@/lib/backup/run";
import { isSameOrigin } from "@/lib/origin";
import { getSession } from "@/lib/session";

export const maxDuration = 120;

/** "Back up now" in Settings. */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Sign in again to back up." }, { status: 401 });
  if (!isSameOrigin(request)) return Response.json({ error: "Forbidden" }, { status: 403 });

  try {
    return Response.json({ location: await runBackup(session.user.id) });
  } catch (error) {
    if (error instanceof BackupError) return Response.json({ error: error.message }, { status: 502 });
    throw error;
  }
}
