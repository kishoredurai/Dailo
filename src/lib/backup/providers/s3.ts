import "server-only";
import { Agent } from "node:https";
import { gzipSync } from "node:zlib";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { S3Config } from "@/lib/backup/config";
import type { BackupBundle } from "@/lib/backup/format";
import { hasPrivateIpHost, publicLookup } from "@/lib/net";
import { BackupError, MARKDOWN_TYPE, README_PATH, readme, trustsUsers, WEEKLY_REPORT_PATH } from "./shared";

/** backups/YYYY/MM/DD.json.gz */
const snapshotKey = (date: string) => `backups/${date.replaceAll("-", "/")}.json.gz`;

function client(config: S3Config): S3Client {
  const trusted = trustsUsers();
  if (config.endpoint && !trusted) {
    const url = new URL(config.endpoint);
    if (url.protocol !== "https:") throw new BackupError("Custom endpoints must use https://.");
    if (hasPrivateIpHost(url)) throw new BackupError("That endpoint is on a private network.");
  }
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint || undefined,
    // MinIO and most S3-compatible services expect bucket names in the path.
    forcePathStyle: Boolean(config.endpoint),
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    maxAttempts: 2,
    // The newer default checksums aren't supported by every S3-compatible service.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    requestHandler: {
      connectionTimeout: 10_000,
      requestTimeout: 60_000,
      ...(!trusted && { httpsAgent: new Agent({ lookup: publicLookup }) }),
    },
  });
}

function s3Error(error: unknown, config: S3Config): BackupError {
  if (error instanceof BackupError) return error;
  const { name, code, $metadata } = error as { name?: string; code?: string; $metadata?: { httpStatusCode?: number } };
  switch (name) {
    case "NoSuchBucket":
      return new BackupError(`Bucket ${config.bucket} doesn't exist.`);
    case "InvalidAccessKeyId":
      return new BackupError("The access key ID wasn't recognized.");
    case "SignatureDoesNotMatch":
      return new BackupError("The secret access key doesn't match the access key ID.");
    case "AccessDenied":
      return new BackupError(`These keys can't write to ${config.bucket}. Allow s3:PutObject on backups/*.`);
    case "PermanentRedirect":
    case "AuthorizationHeaderMalformed":
      return new BackupError(`${config.bucket} isn't in ${config.region}. Check the region.`);
    case "TimeoutError":
      return new BackupError("The storage service didn't respond in time.");
  }
  switch (code) {
    case "EPRIVATE":
      return new BackupError("That endpoint is on a private network.");
    case "ENOTFOUND":
      return new BackupError("Couldn't find the storage service. Check the endpoint and region.");
    case "ECONNREFUSED":
    case "ECONNRESET":
    case "ETIMEDOUT":
      return new BackupError("Couldn't connect to the storage service.");
  }
  console.error("S3 backup failed:", error);
  const status = $metadata?.httpStatusCode;
  return new BackupError(status ? `The storage service answered with HTTP ${status}.` : "Couldn't reach the storage service.");
}

async function withClient<T>(config: S3Config, run: (s3: S3Client) => Promise<T>): Promise<T> {
  let s3: S3Client | undefined;
  try {
    s3 = client(config);
    return await run(s3);
  } catch (error) {
    throw s3Error(error, config);
  } finally {
    s3?.destroy();
  }
}

const put = (s3: S3Client, bucket: string, key: string, body: string | Uint8Array, contentType: string) =>
  s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, CacheControl: "no-cache" }));

export async function uploadToS3(config: S3Config, bundle: BackupBundle): Promise<string> {
  await withClient(config, async (s3) => {
    await put(s3, config.bucket, snapshotKey(bundle.date), gzipSync(bundle.json), "application/gzip");
    for (const report of bundle.reports) {
      await put(s3, config.bucket, WEEKLY_REPORT_PATH(report.weekKey), report.markdown, MARKDOWN_TYPE);
    }
  });
  return `s3://${config.bucket}`;
}

export async function testS3(config: S3Config): Promise<void> {
  await withClient(config, (s3) => put(s3, config.bucket, README_PATH, readme("backups/YYYY/MM/DD.json.gz"), MARKDOWN_TYPE));
}
