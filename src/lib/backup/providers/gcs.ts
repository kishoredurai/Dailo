import "server-only";
import { Storage } from "@google-cloud/storage";
import { type GcsConfig, parseServiceAccount } from "@/lib/backup/config";
import type { BackupBundle } from "@/lib/backup/format";
import {
  BackupError,
  JSON_SNAPSHOT_PATH,
  MARKDOWN_TYPE,
  README_PATH,
  readme,
  serverBackupFolder,
  trustsUsers,
  WEEKLY_REPORT_PATH,
} from "./shared";

/** Without a key, the server's own Google credentials are used (Workload Identity, the VM's service account…). */
type Destination = {
  bucketName: string;
  /** Empty, or a path ending in a slash. */
  folder: string;
  projectId?: string;
  key: ReturnType<typeof parseServiceAccount>;
};

function userDestination(config: GcsConfig): Destination {
  const key = parseServiceAccount(config.serviceAccountJson);
  if (!key && !trustsUsers()) throw new BackupError("Paste the service account's JSON key.");
  return { bucketName: config.bucketName, folder: "", projectId: config.projectId, key };
}

function serverDestination(userId: string): Destination & { location: string } {
  const server = serverBackupFolder(userId);
  if (!server) throw new BackupError("This server has no backup bucket anymore. Pick another destination.");
  return { bucketName: server.bucket, folder: `${server.folder}/`, key: null, location: server.location };
}

function open({ bucketName, projectId, key }: Destination) {
  const storage = new Storage({
    projectId,
    // Only the email and key: other fields of the file (like token_uri) would redirect the auth request.
    ...(key && { credentials: { client_email: key.client_email, private_key: key.private_key } }),
    retryOptions: { maxRetries: 2 },
    timeout: 60_000,
  });
  return storage.bucket(bucketName);
}

function gcsError(error: unknown, { bucketName, key }: Destination): BackupError {
  if (error instanceof BackupError) return error;
  const { code, message = "" } = error as { code?: number | string; message?: string };
  const account = key ? "The service account" : "The server's service account";
  if (!key && /could not (load the default credentials|refresh access token)/i.test(message)) {
    return new BackupError("The server has no Google Cloud credentials. Give it a service account (Workload Identity on GKE, or the VM's).");
  }
  if (code === 401 || /invalid_grant|invalid_client|account not found|private key/i.test(message)) {
    return new BackupError(
      key ? "Google rejected the service account key. It may have been deleted or disabled." : "Google rejected the server's credentials.",
    );
  }
  if (code === 403 && !key && /scope|insufficient permission/i.test(message)) {
    return new BackupError("The server's Google credentials are read-only. Its VM or node pool needs the Storage read/write access scope.");
  }
  if (code === 403 && /storage\.objects\.delete/.test(message)) {
    return new BackupError(`${account} can add files to ${bucketName} but not replace them. Give it the Storage Object User role.`);
  }
  if (code === 403) {
    return new BackupError(`${account} can't write to ${bucketName}. Give it the Storage Object User role on the bucket.`);
  }
  if (code === 404) return new BackupError(`Bucket ${bucketName} doesn't exist.`);
  if (typeof code === "string" && /^(ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT)$/.test(code)) {
    return new BackupError("Couldn't reach Google Cloud Storage.");
  }
  console.error("GCS backup failed:", error);
  return new BackupError(typeof code === "number" ? `Google Cloud Storage answered with HTTP ${code}.` : "Couldn't reach Google Cloud Storage.");
}

const save = (target: ReturnType<typeof open>, path: string, content: string, contentType: string) =>
  target.file(path).save(content, { resumable: false, contentType, metadata: { cacheControl: "no-cache" } });

async function uploadBundle(destination: Destination, bundle: BackupBundle) {
  try {
    const target = open(destination);
    await save(target, destination.folder + JSON_SNAPSHOT_PATH(bundle.date), bundle.json, "application/json");
    for (const report of bundle.reports) {
      await save(target, destination.folder + WEEKLY_REPORT_PATH(report.weekKey), report.markdown, MARKDOWN_TYPE);
    }
  } catch (error) {
    throw gcsError(error, destination);
  }
}

async function writeReadme(destination: Destination) {
  try {
    await save(open(destination), destination.folder + README_PATH, readme("backups/json/YYYY-MM-DD.json"), MARKDOWN_TYPE);
  } catch (error) {
    throw gcsError(error, destination);
  }
}

export async function uploadToGCS(config: GcsConfig, bundle: BackupBundle): Promise<string> {
  await uploadBundle(userDestination(config), bundle);
  return `gs://${config.bucketName}`;
}

export async function testGCS(config: GcsConfig): Promise<void> {
  await writeReadme(userDestination(config));
}

/** Backs up into the account's own folder of the server's bucket. */
export async function uploadToServerBucket(userId: string, bundle: BackupBundle): Promise<string> {
  const destination = serverDestination(userId);
  await uploadBundle(destination, bundle);
  return destination.location;
}

export async function testServerBucket(userId: string): Promise<void> {
  await writeReadme(serverDestination(userId));
}
