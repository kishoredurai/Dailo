import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testGCS, uploadToGCS } from "@/lib/backup/providers/gcs";
import { bundle, SERVICE_ACCOUNT_KEY } from "@/lib/backup/test-fixtures";

const gcs = vi.hoisted(() => {
  const save = vi.fn(async () => {});
  const file = vi.fn<(path: string) => { save: typeof save }>(() => ({ save }));
  const bucket = vi.fn<(name: string) => { file: typeof file }>(() => ({ file }));
  const Storage = vi.fn(function Storage() {
    return { bucket };
  });
  return { save, file, bucket, Storage };
});
vi.mock("@google-cloud/storage", () => ({ Storage: gcs.Storage }));

const config = { projectId: "demo-project", bucketName: "dailo-backups", serviceAccountJson: SERVICE_ACCOUNT_KEY };

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("uploadToGCS", () => {
  it("saves the JSON snapshot and reports into the bucket", async () => {
    await expect(uploadToGCS(config, bundle)).resolves.toBe("gs://dailo-backups");

    expect(gcs.bucket).toHaveBeenCalledWith("dailo-backups");
    expect(gcs.file.mock.calls.map(([path]) => path)).toEqual([
      "backups/json/2026-12-13.json",
      "backups/markdown/2026-W49.md",
      "backups/markdown/2026-W50.md",
    ]);
    expect(gcs.save).toHaveBeenNthCalledWith(1, bundle.json, expect.objectContaining({ resumable: false, contentType: "application/json" }));
    expect(gcs.save).toHaveBeenNthCalledWith(2, bundle.reports[0].markdown, expect.objectContaining({ contentType: "text/markdown; charset=utf-8" }));
  });

  it("authenticates with only the key's email and private key", async () => {
    await uploadToGCS(config, bundle);

    expect(gcs.Storage).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "demo-project",
        credentials: {
          client_email: "dailo@demo-project.iam.gserviceaccount.com",
          private_key: "-----BEGIN PRIVATE KEY-----\nMIIEvQ\n-----END PRIVATE KEY-----\n",
        },
      }),
    );
  });
});

describe("testGCS", () => {
  it.each([
    [401, "Google rejected the service account key"],
    [403, "can't write to dailo-backups"],
    [404, "Bucket dailo-backups doesn't exist."],
  ])("explains HTTP %i responses", async (code, message) => {
    gcs.save.mockRejectedValueOnce(Object.assign(new Error("GCS error"), { code }));

    await expect(testGCS(config)).rejects.toThrow(message);
  });

  it("needs a key unless the server trusts its users", async () => {
    await expect(testGCS({ ...config, serviceAccountJson: "" })).rejects.toThrow("Paste the service account's JSON key.");
    expect(gcs.Storage).not.toHaveBeenCalled();

    vi.stubEnv("BACKUP_TRUST_USERS", "true");
    await testGCS({ ...config, serviceAccountJson: "" });
    expect(gcs.Storage).toHaveBeenCalledWith(expect.not.objectContaining({ credentials: expect.anything() }));
  });
});
