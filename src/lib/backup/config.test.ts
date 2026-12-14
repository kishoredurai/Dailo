import { describe, expect, it } from "vitest";
import {
  describeBackupTarget,
  gcsConfigSchema,
  githubConfigSchema,
  previewBackupConfig,
  s3ConfigSchema,
} from "@/lib/backup/config";
import { SERVICE_ACCOUNT_KEY } from "@/lib/backup/test-fixtures";

const failedFields = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => issue.path.join(".")) ?? [];

describe("githubConfigSchema", () => {
  it("trims values and defaults to the repository's default branch", () => {
    expect(githubConfigSchema.parse({ token: " ghp_x ", owner: "kishore", repo: "dailo-backups" })).toEqual({
      token: "ghp_x",
      owner: "kishore",
      repo: "dailo-backups",
      branch: "",
    });
  });

  it.each([
    [{ owner: "-kishore" }, "owner"],
    [{ repo: ".." }, "repo"],
    [{ repo: "has space" }, "repo"],
    [{ branch: "../main" }, "branch"],
    [{ branch: "feature/" }, "branch"],
  ])("rejects %o", (override, field) => {
    const result = githubConfigSchema.safeParse({ token: "t", owner: "kishore", repo: "backups", ...override });
    expect(failedFields(result)).toEqual([field]);
  });

  it("accepts branch names with slashes", () => {
    expect(githubConfigSchema.parse({ token: "t", owner: "k", repo: "r", branch: "backups/nightly" }).branch).toBe("backups/nightly");
  });
});

describe("s3ConfigSchema", () => {
  const base = { bucket: "dailo-backups", region: "us-east-1", accessKeyId: "AKIA", secretAccessKey: "secret" };

  it("accepts AWS, R2 and MinIO settings", () => {
    expect(s3ConfigSchema.parse(base).endpoint).toBe("");
    expect(s3ConfigSchema.parse({ ...base, region: "auto", endpoint: "https://acc.r2.cloudflarestorage.com" }).region).toBe("auto");
    expect(s3ConfigSchema.safeParse({ ...base, endpoint: "http://minio:9000" }).success).toBe(true);
  });

  it("rejects other URL schemes and bad regions", () => {
    expect(failedFields(s3ConfigSchema.safeParse({ ...base, endpoint: "ftp://files.example.com" }))).toEqual(["endpoint"]);
    expect(failedFields(s3ConfigSchema.safeParse({ ...base, region: "US East" }))).toEqual(["region"]);
  });
});

describe("gcsConfigSchema", () => {
  const base = { projectId: "demo-project", bucketName: "dailo-backups" };

  it("accepts a service account key, or none for server credentials", () => {
    expect(gcsConfigSchema.safeParse({ ...base, serviceAccountJson: SERVICE_ACCOUNT_KEY }).success).toBe(true);
    expect(gcsConfigSchema.parse(base).serviceAccountJson).toBe("");
  });

  it("rejects JSON that isn't a service account key", () => {
    expect(failedFields(gcsConfigSchema.safeParse({ ...base, serviceAccountJson: '{"type":"authorized_user"}' }))).toEqual([
      "serviceAccountJson",
    ]);
  });
});

describe("previewBackupConfig", () => {
  it("shows enough to recognise the destination but no secrets", () => {
    const previews = [
      previewBackupConfig({ target: "GITHUB", config: { token: "ghp_secret123", owner: "kishore", repo: "backups", branch: "main" } }),
      previewBackupConfig({
        target: "S3",
        config: { bucket: "dailo", region: "auto", accessKeyId: "AKIAEXAMPLEKEY1234", secretAccessKey: "s3cr3t-value", endpoint: "" },
      }),
      previewBackupConfig({ target: "GCS", config: { projectId: "demo-project", bucketName: "dailo", serviceAccountJson: SERVICE_ACCOUNT_KEY } }),
    ];

    const text = JSON.stringify(previews);
    for (const secret of ["ghp_secret123", "s3cr3t-value", "AKIAEXAMPLEKEY1234", "PRIVATE KEY"]) expect(text).not.toContain(secret);
    expect(previews[1]).toMatchObject({ accessKeyId: "AKIA…1234" });
    expect(previews[2]).toMatchObject({ serviceAccount: "dailo@demo-project.iam.gserviceaccount.com" });
  });

  it("describes each destination in one line", () => {
    expect(describeBackupTarget({ target: "GITHUB", owner: "kishore", repo: "backups", branch: "main" })).toBe("kishore/backups · main");
    expect(describeBackupTarget({ target: "GITHUB", owner: "kishore", repo: "backups", branch: "" })).toBe("kishore/backups");
    expect(describeBackupTarget({ target: "S3", bucket: "dailo", region: "us-east-1", endpoint: "", accessKeyId: "…" })).toBe(
      "s3://dailo · us-east-1",
    );
    expect(
      describeBackupTarget({ target: "S3", bucket: "dailo", region: "auto", endpoint: "https://acc.r2.cloudflarestorage.com", accessKeyId: "…" }),
    ).toBe("s3://dailo · acc.r2.cloudflarestorage.com");
    expect(describeBackupTarget({ target: "GCS", projectId: "p", bucketName: "dailo", serviceAccount: null })).toBe("gs://dailo");
  });

  it("shows the account's folder in the server's bucket, if it still has one", () => {
    const preview = previewBackupConfig({ target: "SERVER", config: {} }, "gs://acme/users/u1");

    expect(preview).toEqual({ target: "SERVER", location: "gs://acme/users/u1" });
    expect(describeBackupTarget(preview)).toBe("gs://acme/users/u1");
    expect(describeBackupTarget(previewBackupConfig({ target: "SERVER", config: {} }))).toBe("This server has no backup bucket anymore");
  });
});
