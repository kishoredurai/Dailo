import { exportUserData } from "@/lib/backup/exporter";
import { isValidTimeZone, todayKey } from "@/lib/dates";
import { getSession } from "@/lib/session";

/** Downloads the same JSON the cloud backups contain. */
export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ error: "Sign in to download a backup." }, { status: 401 });

  const document = await exportUserData(session.user.id);
  const { timezone } = document.account;
  const date = todayKey(isValidTimeZone(timezone) ? timezone : "UTC");
  return new Response(`${JSON.stringify(document, null, 2)}\n`, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="dailo-backup-${date}.json"`,
      "cache-control": "no-store",
    },
  });
}
