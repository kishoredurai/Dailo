import { gzipSync } from "node:zlib";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { users } from "@/db/schema";
import { disconnectBackup, restoreFromBackup, saveBackupDestination, testBackupConnection } from "@/lib/actions/backup";
import { exportUserData } from "@/lib/backup/exporter";
import { testServerBucket } from "@/lib/backup/providers/gcs";
import { testGitHub } from "@/lib/backup/providers/github";
import { testS3 } from "@/lib/backup/providers/s3";
import { BackupError } from "@/lib/backup/run";
import { decryptJson } from "@/lib/crypto";
import { getBackupSettings } from "@/lib/queries/backup";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";

vi.mock("@/lib/backup/providers/github", () => ({ testGitHub: vi.fn(async () => {}), uploadToGitHub: vi.fn() }));
vi.mock("@/lib/backup/providers/s3", () => ({ testS3: vi.fn(async () => {}), uploadToS3: vi.fn() }));
vi.mock("@/lib/backup/providers/gcs", () => ({
  testGCS: vi.fn(async () => {}),
  uploadToGCS: vi.fn(),
  testServerBucket: vi.fn(async () => {}),
  uploadToServerBucket: vi.fn(),
}));

const GITHUB = { token: "ghp_secret_token", owner: "kishore", repo: "backups", branch: "" };
const S3 = { bucket: "dailo", region: "us-east-1", accessKeyId: "AKIAEXAMPLEKEY", secretAccessKey: "s3cr3t", endpoint: "" };

async function signedInUser() {
  const user = await factories.createUser();
  signInAs(user);
  return user;
}

async function stored(userId: string) {
  const [row] = await db.select().from(users).where(eq(users.id, userId));
  return {
    target: row.activeBackupProvider,
    raw: row.encryptedBackupConfig,
    config: row.encryptedBackupConfig ? decryptJson(row.encryptedBackupConfig, userId) : null,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("saveBackupDestination", () => {
  it("tests the destination, then stores it encrypted", async () => {
    const user = await signedInUser();

    expect(await saveBackupDestination("GITHUB", GITHUB)).toEqual({ ok: true, data: null });

    expect(testGitHub).toHaveBeenCalledWith(GITHUB);
    const saved = await stored(user.id);
    expect(saved).toMatchObject({ target: "GITHUB", config: GITHUB });
    expect(saved.raw).not.toContain("ghp_secret_token");
  });

  it("doesn't save a destination that fails the test", async () => {
    const user = await signedInUser();
    vi.mocked(testGitHub).mockRejectedValueOnce(new BackupError("GitHub rejected the token."));

    expect(await saveBackupDestination("GITHUB", GITHUB)).toMatchObject({ ok: false, error: "GitHub rejected the token." });
    expect(await stored(user.id)).toMatchObject({ target: "NONE", config: null });
  });

  it("reports invalid fields by name without testing", async () => {
    await signedInUser();

    expect(await saveBackupDestination("GITHUB", { ...GITHUB, owner: "-nope", token: "" })).toMatchObject({
      ok: false,
      fieldErrors: { owner: [expect.any(String)], token: ["Paste a GitHub token."] },
    });
    expect(testGitHub).not.toHaveBeenCalled();
  });

  it("keeps saved secrets that are left blank while editing", async () => {
    const user = await signedInUser();
    await saveBackupDestination("GITHUB", GITHUB);

    expect(await saveBackupDestination("GITHUB", { ...GITHUB, token: "", branch: "nightly" })).toMatchObject({ ok: true });
    expect((await stored(user.id)).config).toEqual({ ...GITHUB, branch: "nightly" });
  });

  it("needs every secret again when switching provider", async () => {
    await signedInUser();
    await saveBackupDestination("GITHUB", GITHUB);

    expect(await saveBackupDestination("S3", { ...S3, accessKeyId: "", secretAccessKey: "" })).toMatchObject({
      ok: false,
      fieldErrors: { accessKeyId: [expect.any(String)], secretAccessKey: [expect.any(String)] },
    });
    expect(testS3).not.toHaveBeenCalled();
  });

  it("requires a GCS key unless the server trusts its users", async () => {
    await signedInUser();
    const gcs = { projectId: "demo-project", bucketName: "dailo-backups", serviceAccountJson: "" };

    expect(await saveBackupDestination("GCS", gcs)).toMatchObject({
      ok: false,
      fieldErrors: { serviceAccountJson: ["Paste the service account's JSON key."] },
    });
    vi.stubEnv("BACKUP_TRUST_USERS", "true");
    expect(await saveBackupDestination("GCS", gcs)).toMatchObject({ ok: true });
  });

  it("offers this server's bucket only when the server has one, and stores nothing for it", async () => {
    const user = await signedInUser();
    vi.stubEnv("BACKUP_GCS_BUCKET", "");
    vi.stubEnv("BACKUP_GCS_PREFIX", "");

    expect(await saveBackupDestination("SERVER", {})).toMatchObject({ ok: false, error: "This server doesn't have a backup bucket." });
    expect(await getBackupSettings(user.id)).toMatchObject({ preview: null, serverLocation: null });

    vi.stubEnv("BACKUP_GCS_BUCKET", "acme-backups");
    await saveBackupDestination("GITHUB", GITHUB);
    expect(await saveBackupDestination("SERVER", {})).toEqual({ ok: true, data: null });

    expect(testServerBucket).toHaveBeenCalledWith(user.id);
    expect(await stored(user.id)).toMatchObject({ target: "SERVER", raw: null });
    const location = `gs://acme-backups/users/${user.id}`;
    expect(await getBackupSettings(user.id)).toMatchObject({ preview: { target: "SERVER", location }, serverLocation: location });

    vi.stubEnv("BACKUP_GCS_BUCKET", "");
    expect(await getBackupSettings(user.id)).toMatchObject({ preview: { target: "SERVER", location: null }, serverLocation: null });
  });

  it("rejects providers it doesn't know", async () => {
    await signedInUser();

    expect(await saveBackupDestination("FTP" as never, {})).toMatchObject({ ok: false });
  });
});

describe("getBackupSettings", () => {
  it("describes the destination without its secrets", async () => {
    const user = await signedInUser();
    await saveBackupDestination("S3", S3);

    const settings = await getBackupSettings(user.id);

    expect(settings).toMatchObject({
      preview: { target: "S3", bucket: "dailo", region: "us-east-1", accessKeyId: "AKIA…EKEY" },
      unreadableTarget: null,
      lastBackupError: null,
    });
    expect(JSON.stringify(settings)).not.toContain("s3cr3t");
  });

  it("flags settings it can no longer decrypt", async () => {
    const user = await factories.createUser({ activeBackupProvider: "S3", encryptedBackupConfig: "v1.not.really.encrypted" });

    expect(await getBackupSettings(user.id)).toMatchObject({ preview: null, unreadableTarget: "S3" });
  });
});

describe("testBackupConnection and disconnectBackup", () => {
  it("re-tests the saved destination, then turns backups off", async () => {
    const user = await signedInUser();
    expect(await testBackupConnection()).toMatchObject({ ok: false, error: "Set up a backup destination first." });
    await saveBackupDestination("GITHUB", GITHUB);
    vi.mocked(testGitHub).mockClear();

    expect(await testBackupConnection()).toEqual({ ok: true, data: null });
    expect(testGitHub).toHaveBeenCalledWith(GITHUB);

    expect(await disconnectBackup()).toEqual({ ok: true, data: null });
    expect(await stored(user.id)).toMatchObject({ target: "NONE", raw: null });
  });
});

describe("restoreFromBackup", () => {
  const formWith = (content: BlobPart, name = "dailo-backup.json") => {
    const data = new FormData();
    data.set("file", new File([content], name));
    return data;
  };

  async function exportedJson() {
    const source = await factories.createUser();
    await factories.createWorkLog(source.id, { content: "From the backup" });
    return JSON.stringify(await exportUserData(source.id));
  }

  it("restores a downloaded JSON backup", async () => {
    const json = await exportedJson();
    await signedInUser();

    expect(await restoreFromBackup(formWith(json))).toEqual({
      ok: true,
      data: { projectsAdded: 0, entriesAdded: 1, entriesMerged: 0, entriesSkipped: 0 },
    });
  });

  it("accepts the gzipped snapshots from S3", async () => {
    const json = await exportedJson();
    await signedInUser();

    expect(await restoreFromBackup(formWith(new Uint8Array(gzipSync(json)), "13.json.gz"))).toMatchObject({
      ok: true,
      data: { entriesAdded: 1 },
    });
  });

  it("explains files it can't use", async () => {
    await signedInUser();

    expect(await restoreFromBackup(new FormData())).toMatchObject({ ok: false, error: "Choose a backup file." });
    expect(await restoreFromBackup(formWith("hello"))).toMatchObject({ ok: false, error: "That file isn't valid JSON." });
    expect(await restoreFromBackup(formWith(new Uint8Array([0x1f, 0x8b, 0, 1, 2])))).toMatchObject({
      ok: false,
      error: "That file couldn't be unzipped.",
    });
  });
});
