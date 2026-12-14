import "server-only";

/** A backup failure whose message is safe to show to the user. */
export class BackupError extends Error {}

/**
 * Only for deployments where every account is trusted: lets backups reach private networks
 * or plain http (MinIO on a LAN), and GCS fall back to the server's own Google credentials.
 */
export function trustsUsers(): boolean {
  return process.env.BACKUP_TRUST_USERS === "true";
}

export type ServerFolder = { bucket: string; folder: string; location: string };

/**
 * The account's own folder in the bucket set by BACKUP_GCS_BUCKET, which the server writes with
 * its own Google credentials. Null when the server has no bucket.
 */
export function serverBackupFolder(userId: string): ServerFolder | null {
  const bucket = process.env.BACKUP_GCS_BUCKET?.trim().replace(/^gs:\/\//, "").replace(/\/+$/, "");
  if (!bucket) return null;
  const prefix = process.env.BACKUP_GCS_PREFIX?.trim().replace(/^\/+|\/+$/g, "");
  const folder = `${prefix ? `${prefix}/` : ""}users/${userId}`;
  return { bucket, folder, location: `gs://${bucket}/${folder}` };
}

export const README_PATH = "backups/README.md";

/** Written by Test connection, which proves write access without touching real backups. */
export function readme(jsonPath: string): string {
  return [
    "# Dailo backups",
    "",
    'Dailo writes here every night and whenever you press "Back up now" in Settings.',
    "",
    `- \`${jsonPath}\`: a JSON snapshot of all projects and entries. Restore one from Settings → Backups.`,
    "- `backups/markdown/YYYY-Www.md`: a readable report for each week, updated as the week goes on.",
    "",
  ].join("\n");
}

export const JSON_SNAPSHOT_PATH = (date: string) => `backups/json/${date}.json`;
export const WEEKLY_REPORT_PATH = (weekKey: string) => `backups/markdown/${weekKey}.md`;
export const MARKDOWN_TYPE = "text/markdown; charset=utf-8";
