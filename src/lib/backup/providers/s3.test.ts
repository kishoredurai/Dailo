import { gunzipSync } from "node:zlib";
import { type PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { afterEach, describe, expect, it, vi } from "vitest";
import { testS3, uploadToS3 } from "@/lib/backup/providers/s3";
import { bundle } from "@/lib/backup/test-fixtures";

const config = { bucket: "dailo", region: "us-east-1", accessKeyId: "AKIAEXAMPLE", secretAccessKey: "secret", endpoint: "" };

const sentInputs = (send: { mock: { calls: unknown[][] } }) => send.mock.calls.map(([command]) => (command as PutObjectCommand).input);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("uploadToS3", () => {
  it("uploads gzipped JSON under the date and the Markdown reports", async () => {
    const send = vi.spyOn(S3Client.prototype, "send").mockResolvedValue({} as never);

    await expect(uploadToS3(config, bundle)).resolves.toBe("s3://dailo");

    const inputs = sentInputs(send);
    expect(inputs.map((input) => input.Key)).toEqual([
      "backups/2026/12/13.json.gz",
      "backups/markdown/2026-W49.md",
      "backups/markdown/2026-W50.md",
    ]);
    expect(inputs[0]).toMatchObject({ Bucket: "dailo", ContentType: "application/gzip" });
    expect(gunzipSync(inputs[0].Body as Uint8Array).toString()).toBe(bundle.json);
    expect(inputs[1]).toMatchObject({ Body: bundle.reports[0].markdown, ContentType: "text/markdown; charset=utf-8" });
  });
});

describe("testS3", () => {
  it.each([
    ["NoSuchBucket", "Bucket dailo doesn't exist."],
    ["InvalidAccessKeyId", "access key ID wasn't recognized"],
    ["SignatureDoesNotMatch", "secret access key doesn't match"],
    ["AccessDenied", "can't write to dailo"],
    ["PermanentRedirect", "dailo isn't in us-east-1"],
  ])("explains %s", async (name, message) => {
    vi.spyOn(S3Client.prototype, "send").mockRejectedValue(Object.assign(new Error("S3 error"), { name }));

    await expect(testS3(config)).rejects.toThrow(message);
  });

  it("refuses plain http and private addresses before connecting", async () => {
    const send = vi.spyOn(S3Client.prototype, "send");

    await expect(testS3({ ...config, endpoint: "http://storage.example.com" })).rejects.toThrow("must use https://");
    await expect(testS3({ ...config, endpoint: "https://10.0.0.5:9000" })).rejects.toThrow("private network");
    await expect(testS3({ ...config, endpoint: "https://[::1]:9000" })).rejects.toThrow("private network");
    expect(send).not.toHaveBeenCalled();
  });

  it("refuses hostnames that resolve to private addresses when connecting", async () => {
    await expect(testS3({ ...config, endpoint: "https://localhost:9" })).rejects.toThrow("private network");
  });

  it("lets trusted deployments use MinIO on their own network", async () => {
    vi.stubEnv("BACKUP_TRUST_USERS", "true");
    const send = vi.spyOn(S3Client.prototype, "send").mockResolvedValue({} as never);

    await testS3({ ...config, endpoint: "http://minio:9000" });

    expect(sentInputs(send)).toEqual([expect.objectContaining({ Bucket: "dailo", Key: "backups/README.md" })]);
  });
});
