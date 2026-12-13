import { z } from "zod";

export const BACKUP_TARGETS = ["GITHUB", "S3", "GCS"] as const;
export type BackupTarget = (typeof BACKUP_TARGETS)[number];

export const BACKUP_TARGET_LABELS: Record<BackupTarget, string> = {
  GITHUB: "GitHub",
  S3: "S3-compatible",
  GCS: "Google Cloud Storage",
};

/** The parts of a service account key the server needs; null if the JSON isn't one. */
export function parseServiceAccount(json: string): { client_email: string; private_key: string } | null {
  try {
    const key: unknown = JSON.parse(json);
    if (!key || typeof key !== "object") return null;
    const { client_email, private_key } = key as Record<string, unknown>;
    if (typeof client_email !== "string" || typeof private_key !== "string") return null;
    if (!private_key.includes("PRIVATE KEY")) return null;
    return { client_email, private_key };
  } catch {
    return null;
  }
}

export const githubConfigSchema = z.object({
  token: z.string().trim().min(1, "Paste a GitHub token.").max(500, "That token is too long."),
  owner: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/, "Enter the account or organization that owns the repository."),
  repo: z
    .string()
    .trim()
    .regex(/^(?!\.\.?$)[\w.-]{1,100}$/, "Enter the repository name."),
  /** Empty means the repository's default branch. */
  branch: z
    .string()
    .trim()
    .max(250)
    .regex(/^$|^(?![./-])(?!.*(?:\.\.|\/\/|@\{))[\w./-]*[\w-]$/, "That isn't a valid branch name.")
    .default(""),
});

export const s3ConfigSchema = z.object({
  bucket: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][\w.-]{1,253}[A-Za-z0-9]$/, "Enter the bucket name."),
  region: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{2,40}$/, "Enter a region such as us-east-1 (R2 uses auto)."),
  accessKeyId: z.string().trim().min(1, "Enter the access key ID.").max(256),
  secretAccessKey: z.string().trim().min(1, "Enter the secret access key.").max(256),
  /** For Cloudflare R2, MinIO and other S3-compatible services; empty means AWS. */
  endpoint: z
    .string()
    .trim()
    .max(2048)
    .pipe(z.union([z.literal(""), z.url({ protocol: /^https?$/, error: "Enter a URL like https://storage.example.com" })]))
    .default(""),
});

export const gcsConfigSchema = z.object({
  projectId: z
    .string()
    .trim()
    .regex(/^[a-z0-9.:-]{4,100}$/, "Enter the Google Cloud project ID."),
  bucketName: z
    .string()
    .trim()
    .regex(/^[a-z0-9][\w.-]{1,220}[a-z0-9]$/, "Enter the bucket name."),
  /** Empty only when the server allows its own Google credentials. */
  serviceAccountJson: z
    .string()
    .trim()
    .max(20_000, "That doesn't look like a key file.")
    .refine((json) => json === "" || parseServiceAccount(json) !== null, "Paste the whole JSON key file of a service account.")
    .default(""),
});

export type GitHubConfig = z.output<typeof githubConfigSchema>;
export type S3Config = z.output<typeof s3ConfigSchema>;
export type GcsConfig = z.output<typeof gcsConfigSchema>;

export const backupConfigSchema = z.discriminatedUnion("target", [
  z.object({ target: z.literal("GITHUB"), config: githubConfigSchema }),
  z.object({ target: z.literal("S3"), config: s3ConfigSchema }),
  z.object({ target: z.literal("GCS"), config: gcsConfigSchema }),
]);
export type BackupConfig = z.output<typeof backupConfigSchema>;

/** Fields never sent back to the browser. Leaving one blank while editing keeps the saved value. */
export const SECRET_FIELDS = {
  GITHUB: ["token"],
  S3: ["accessKeyId", "secretAccessKey"],
  GCS: ["serviceAccountJson"],
} as const satisfies Record<BackupTarget, readonly string[]>;

/** What the settings page shows of a saved destination. */
export type BackupConfigPreview =
  | { target: "GITHUB"; owner: string; repo: string; branch: string }
  | { target: "S3"; bucket: string; region: string; endpoint: string; accessKeyId: string }
  | { target: "GCS"; projectId: string; bucketName: string; serviceAccount: string | null };

const maskKey = (key: string) => (key.length > 10 ? `${key.slice(0, 4)}…${key.slice(-4)}` : "…");

export function previewBackupConfig({ target, config }: BackupConfig): BackupConfigPreview {
  switch (target) {
    case "GITHUB":
      return { target, owner: config.owner, repo: config.repo, branch: config.branch };
    case "S3":
      return { target, bucket: config.bucket, region: config.region, endpoint: config.endpoint, accessKeyId: maskKey(config.accessKeyId) };
    case "GCS":
      return {
        target,
        projectId: config.projectId,
        bucketName: config.bucketName,
        serviceAccount: parseServiceAccount(config.serviceAccountJson)?.client_email ?? null,
      };
  }
}

/** One line naming where backups go, like "you/backups · main" or "s3://bucket". */
export function describeBackupTarget(preview: BackupConfigPreview): string {
  switch (preview.target) {
    case "GITHUB":
      return `${preview.owner}/${preview.repo}${preview.branch ? ` · ${preview.branch}` : ""}`;
    case "S3":
      return `s3://${preview.bucket}${preview.endpoint ? ` · ${new URL(preview.endpoint).host}` : ` · ${preview.region}`}`;
    case "GCS":
      return `gs://${preview.bucketName}`;
  }
}
