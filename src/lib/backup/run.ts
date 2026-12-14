import "server-only";
import { eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { type BackupConfig, backupConfigSchema, type BackupTarget, BACKUP_TARGETS } from "@/lib/backup/config";
import { buildBackupBundle } from "@/lib/backup/exporter";
import type { BackupBundle } from "@/lib/backup/format";
import { testGCS, testServerBucket, uploadToGCS, uploadToServerBucket } from "@/lib/backup/providers/gcs";
import { testGitHub, uploadToGitHub } from "@/lib/backup/providers/github";
import { testS3, uploadToS3 } from "@/lib/backup/providers/s3";
import { BackupError } from "@/lib/backup/providers/shared";
import { decryptJson } from "@/lib/crypto";

export { BackupError };

export type StoredBackupConfig =
  | { status: "none" }
  | { status: "unreadable"; target: BackupTarget }
  | { status: "ready"; config: BackupConfig };

/** The saved destination, decrypted. Unreadable means ENCRYPTION_SECRET changed or the data is damaged. */
export async function loadBackupConfig(userId: string): Promise<StoredBackupConfig> {
  const [row] = await db
    .select({ target: users.activeBackupProvider, encrypted: users.encryptedBackupConfig })
    .from(users)
    .where(eq(users.id, userId));
  if (!row || row.target === "NONE") return { status: "none" };
  // Nothing is stored for the server's bucket: the server decides where it is.
  if (row.target === "SERVER") return { status: "ready", config: { target: "SERVER", config: {} } };
  if (!row.encrypted) return { status: "none" };
  const target = row.target as BackupTarget;
  if (!BACKUP_TARGETS.includes(target)) return { status: "none" };
  try {
    const parsed = backupConfigSchema.safeParse({ target, config: decryptJson(row.encrypted, userId) });
    return parsed.success ? { status: "ready", config: parsed.data } : { status: "unreadable", target };
  } catch {
    return { status: "unreadable", target };
  }
}

export function testBackupTarget(userId: string, backup: BackupConfig): Promise<void> {
  switch (backup.target) {
    case "SERVER":
      return testServerBucket(userId);
    case "GITHUB":
      return testGitHub(backup.config);
    case "S3":
      return testS3(backup.config);
    case "GCS":
      return testGCS(backup.config);
  }
}

function upload(userId: string, backup: BackupConfig, bundle: BackupBundle): Promise<string> {
  switch (backup.target) {
    case "SERVER":
      return uploadToServerBucket(userId, bundle);
    case "GITHUB":
      return uploadToGitHub(backup.config, bundle);
    case "S3":
      return uploadToS3(backup.config, bundle);
    case "GCS":
      return uploadToGCS(backup.config, bundle);
  }
}

/** Uploads a fresh backup and records the outcome, so nightly failures show up in Settings. */
export async function runBackup(userId: string, now: Date = new Date()): Promise<string> {
  const stored = await loadBackupConfig(userId);
  if (stored.status === "none") throw new BackupError("Set up a backup destination first.");

  try {
    if (stored.status === "unreadable") {
      throw new BackupError("The saved backup settings can't be read anymore. Enter them again.");
    }
    const location = await upload(userId, stored.config, await buildBackupBundle(userId, now));
    await db.update(users).set({ lastBackupAt: now, lastBackupError: null }).where(eq(users.id, userId));
    return location;
  } catch (error) {
    if (!(error instanceof BackupError)) console.error(`Backup for user ${userId} failed:`, error);
    const failure = error instanceof BackupError ? error : new BackupError("The backup failed unexpectedly.");
    await db.update(users).set({ lastBackupError: failure.message }).where(eq(users.id, userId));
    throw failure;
  }
}

/** The nightly run: every user with a destination, a few at a time. */
export async function backupAllUsers(now: Date = new Date()): Promise<{ succeeded: number; failed: number }> {
  const rows = await db.select({ id: users.id }).from(users).where(ne(users.activeBackupProvider, "NONE"));
  const result = { succeeded: 0, failed: 0 };
  for (let start = 0; start < rows.length; start += 4) {
    await Promise.all(
      rows.slice(start, start + 4).map((row) =>
        runBackup(row.id, now).then(
          () => {
            result.succeeded += 1;
          },
          () => {
            result.failed += 1;
          },
        ),
      ),
    );
  }
  return result;
}
