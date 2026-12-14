import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { type BackupConfigPreview, type BackupTarget, previewBackupConfig } from "@/lib/backup/config";
import { serverBackupFolder, trustsUsers } from "@/lib/backup/providers/shared";
import { loadBackupConfig } from "@/lib/backup/run";

export type BackupSettings = {
  preview: BackupConfigPreview | null;
  /** Set when a destination is saved but can't be decrypted. */
  unreadableTarget: BackupTarget | null;
  lastBackupAt: string | null;
  lastBackupError: string | null;
  /** The server lets users skip the GCS key and use private endpoints. */
  trusted: boolean;
  /** The account's folder in the server's bucket, like gs://bucket/users/<id>; null when the server has none. */
  serverLocation: string | null;
};

export async function getBackupSettings(userId: string): Promise<BackupSettings> {
  const [stored, [row]] = await Promise.all([
    loadBackupConfig(userId),
    db.select({ lastBackupAt: users.lastBackupAt, lastBackupError: users.lastBackupError }).from(users).where(eq(users.id, userId)),
  ]);
  const serverLocation = serverBackupFolder(userId)?.location ?? null;
  return {
    preview: stored.status === "ready" ? previewBackupConfig(stored.config, serverLocation) : null,
    unreadableTarget: stored.status === "unreadable" ? stored.target : null,
    lastBackupAt: row?.lastBackupAt?.toISOString() ?? null,
    lastBackupError: row?.lastBackupError ?? null,
    trusted: trustsUsers(),
    serverLocation,
  };
}
