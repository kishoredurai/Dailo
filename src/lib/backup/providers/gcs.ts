import "server-only";
import { Storage } from "@google-cloud/storage";
import { type GcsConfig, parseServiceAccount } from "@/lib/backup/config";
import type { BackupBundle } from "@/lib/backup/format";
import { BackupError, JSON_SNAPSHOT_PATH, MARKDOWN_TYPE, README_PATH, readme, trustsUsers, WEEKLY_REPORT_PATH } from "./shared";

function bucket(config: GcsConfig) {
  const key = parseServiceAccount(config.serviceAccountJson);
  if (!key && !trustsUsers()) throw new BackupError("Paste the service account's JSON key.");
  const storage = new Storage({
    projectId: config.projectId,
    // Only the email and key: other fields of the file (like token_uri) would redirect the auth request.
    ...(key && { credentials: { client_email: key.client_email, private_key: key.private_key } }),
    retryOptions: { maxRetries: 2 },
    timeout: 60_000,
  });
  return storage.bucket(config.bucketName);
}

function gcsError(error: unknown, config: GcsConfig): BackupError {
  if (error instanceof BackupError) return error;
  const { code, message = "" } = error as { code?: number | string; message?: string };
  if (code === 401 || /invalid_grant|invalid_client|account not found|private key/i.test(message)) {
    return new BackupError("Google rejected the service account key. It may have been deleted or disabled.");
  }
  if (code === 403) {
    return new BackupError(`The service account can't write to ${config.bucketName}. Give it the Storage Object User role on the bucket.`);
  }
  if (code === 404) return new BackupError(`Bucket ${config.bucketName} doesn't exist.`);
  if (typeof code === "string" && /^(ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT)$/.test(code)) {
    return new BackupError("Couldn't reach Google Cloud Storage.");
  }
  console.error("GCS backup failed:", error);
  return new BackupError(typeof code === "number" ? `Google Cloud Storage answered with HTTP ${code}.` : "Couldn't reach Google Cloud Storage.");
}

const save = (target: ReturnType<typeof bucket>, path: string, content: string, contentType: string) =>
  target.file(path).save(content, { resumable: false, contentType, metadata: { cacheControl: "no-cache" } });

export async function uploadToGCS(config: GcsConfig, bundle: BackupBundle): Promise<string> {
  try {
    const target = bucket(config);
    await save(target, JSON_SNAPSHOT_PATH(bundle.date), bundle.json, "application/json");
    for (const report of bundle.reports) await save(target, WEEKLY_REPORT_PATH(report.weekKey), report.markdown, MARKDOWN_TYPE);
  } catch (error) {
    throw gcsError(error, config);
  }
  return `gs://${config.bucketName}`;
}

export async function testGCS(config: GcsConfig): Promise<void> {
  try {
    await save(bucket(config), README_PATH, readme("backups/json/YYYY-MM-DD.json"), MARKDOWN_TYPE);
  } catch (error) {
    throw gcsError(error, config);
  }
}
