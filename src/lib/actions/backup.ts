"use server";

import { gunzipSync } from "node:zlib";
import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { users } from "@/db/schema";
import { type ActionResult, type FieldErrors, fail, ok } from "@/lib/action-result";
import { BACKUP_TARGETS, type BackupTarget, backupConfigSchema, SECRET_FIELDS } from "@/lib/backup/config";
import { parseBackup } from "@/lib/backup/format";
import { serverBackupFolder, trustsUsers } from "@/lib/backup/providers/shared";
import { type RestoreSummary, restoreBackup } from "@/lib/backup/restore";
import { BackupError, loadBackupConfig, testBackupTarget } from "@/lib/backup/run";
import { encryptJson } from "@/lib/crypto";
import { requireUser } from "@/lib/session";

const INVALID = "Please check the highlighted fields.";
/** Keep in sync with experimental.serverActions.bodySizeLimit in next.config.ts. */
const MAX_RESTORE_BYTES = 8 * 1024 * 1024;

/**
 * Validates the destination, proves it's writable by writing backups/README.md, then saves it
 * encrypted. Secret fields left blank keep their saved values.
 */
export async function saveBackupDestination(target: BackupTarget, values: Record<string, string>): Promise<ActionResult> {
  const user = await requireUser();
  if (!BACKUP_TARGETS.includes(target)) return fail(INVALID);

  const config: Record<string, unknown> = { ...values };
  const stored = await loadBackupConfig(user.id);
  if (stored.status === "ready" && stored.config.target === target) {
    const saved = stored.config.config as Record<string, string>;
    for (const field of SECRET_FIELDS[target]) {
      if (!String(config[field] ?? "").trim()) config[field] = saved[field];
    }
  }

  const parsed = backupConfigSchema.safeParse({ target, config });
  if (!parsed.success) {
    const fieldErrors: FieldErrors = {};
    for (const issue of parsed.error.issues) (fieldErrors[String(issue.path.at(-1))] ??= []).push(issue.message);
    return fail(parsed.error.issues[0]?.message ?? INVALID, fieldErrors);
  }
  if (parsed.data.target === "GCS" && !parsed.data.config.serviceAccountJson && !trustsUsers()) {
    const message = "Paste the service account's JSON key.";
    return fail(message, { serviceAccountJson: [message] });
  }
  if (parsed.data.target === "SERVER" && !serverBackupFolder(user.id)) return fail("This server doesn't have a backup bucket.");

  try {
    await testBackupTarget(user.id, parsed.data);
  } catch (error) {
    if (error instanceof BackupError) return fail(error.message);
    throw error;
  }

  await db
    .update(users)
    .set({
      activeBackupProvider: target,
      encryptedBackupConfig: parsed.data.target === "SERVER" ? null : encryptJson(parsed.data.config, user.id),
      lastBackupError: null,
    })
    .where(eq(users.id, user.id));
  refresh();
  return ok();
}

export async function testBackupConnection(): Promise<ActionResult> {
  const user = await requireUser();
  const stored = await loadBackupConfig(user.id);
  if (stored.status === "none") return fail("Set up a backup destination first.");
  if (stored.status === "unreadable") return fail("The saved backup settings can't be read anymore. Enter them again.");
  try {
    await testBackupTarget(user.id, stored.config);
  } catch (error) {
    if (error instanceof BackupError) return fail(error.message);
    throw error;
  }
  return ok();
}

export async function disconnectBackup(): Promise<ActionResult> {
  const user = await requireUser();
  await db
    .update(users)
    .set({ activeBackupProvider: "NONE", encryptedBackupConfig: null, lastBackupError: null })
    .where(eq(users.id, user.id));
  refresh();
  return ok();
}

/** Adds what's missing from a JSON backup (or the gzipped one from S3); nothing is overwritten. */
export async function restoreFromBackup(formData: FormData): Promise<ActionResult<RestoreSummary>> {
  const user = await requireUser();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choose a backup file.");
  if (file.size > MAX_RESTORE_BYTES) return fail("That file is larger than 8 MB.");

  let bytes = Buffer.from(await file.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    try {
      bytes = gunzipSync(bytes, { maxOutputLength: 16 * MAX_RESTORE_BYTES });
    } catch {
      return fail("That file couldn't be unzipped.");
    }
  }
  const parsed = parseBackup(bytes.toString("utf8"));
  if (!parsed.ok) return fail(parsed.error);

  const summary = await restoreBackup(user.id, parsed.data);
  refresh();
  return ok(summary);
}
