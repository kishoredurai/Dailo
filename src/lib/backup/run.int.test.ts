import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { users } from "@/db/schema";
import type { GitHubConfig } from "@/lib/backup/config";
import { uploadToServerBucket } from "@/lib/backup/providers/gcs";
import { uploadToGitHub } from "@/lib/backup/providers/github";
import { BackupError, backupAllUsers, runBackup } from "@/lib/backup/run";
import { encryptJson } from "@/lib/crypto";
import * as factories from "@/test/factories";

vi.mock("@/lib/backup/providers/github", () => ({ uploadToGitHub: vi.fn(), testGitHub: vi.fn() }));
vi.mock("@/lib/backup/providers/gcs", () => ({ uploadToGCS: vi.fn(), testGCS: vi.fn(), uploadToServerBucket: vi.fn(), testServerBucket: vi.fn() }));

const GITHUB: GitHubConfig = { token: "ghp_test", owner: "kishore", repo: "backups", branch: "" };
const LOCATION = "github.com/kishore/backups";

async function saveDestination(userId: string, config: GitHubConfig = GITHUB) {
  await db
    .update(users)
    .set({ activeBackupProvider: "GITHUB", encryptedBackupConfig: encryptJson(config, userId) })
    .where(eq(users.id, userId));
}

async function backupStatus(userId: string) {
  const [row] = await db
    .select({ lastBackupAt: users.lastBackupAt, lastBackupError: users.lastBackupError })
    .from(users)
    .where(eq(users.id, userId));
  return row;
}

beforeEach(() => {
  vi.mocked(uploadToGitHub).mockResolvedValue(LOCATION);
});

describe("runBackup", () => {
  it("uploads the user's data dated in their time zone and records the success", async () => {
    const user = await factories.createUser();
    await factories.createWorkLog(user.id, { content: "Shipped backups", workDate: "2026-12-14" });
    await saveDestination(user.id);
    // 01:30 on Dec 14 in Kolkata.
    const now = new Date("2026-12-13T20:00:00Z");

    await expect(runBackup(user.id, now)).resolves.toBe(LOCATION);

    const [config, bundle] = vi.mocked(uploadToGitHub).mock.calls[0];
    expect(config).toEqual(GITHUB);
    expect(bundle.date).toBe("2026-12-14");
    expect(JSON.parse(bundle.json).entries).toEqual([expect.objectContaining({ content: "Shipped backups" })]);
    expect(bundle.reports.map((report) => report.weekKey)).toEqual(["2026-W50", "2026-W51"]);
    expect(await backupStatus(user.id)).toEqual({ lastBackupAt: now, lastBackupError: null });
  });

  it("records why a backup failed and keeps the last success", async () => {
    const lastSuccess = new Date("2026-12-12T02:00:00Z");
    const user = await factories.createUser({ lastBackupAt: lastSuccess });
    await saveDestination(user.id);
    vi.mocked(uploadToGitHub).mockRejectedValueOnce(new BackupError("GitHub rejected the token."));

    await expect(runBackup(user.id)).rejects.toThrow("GitHub rejected the token.");
    expect(await backupStatus(user.id)).toEqual({ lastBackupAt: lastSuccess, lastBackupError: "GitHub rejected the token." });
  });

  it("stores a generic message for unexpected errors", async () => {
    const user = await factories.createUser();
    await saveDestination(user.id);
    vi.mocked(uploadToGitHub).mockRejectedValueOnce(new Error("socket hang up"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(runBackup(user.id)).rejects.toThrow("The backup failed unexpectedly.");
    expect(await backupStatus(user.id)).toMatchObject({ lastBackupError: "The backup failed unexpectedly." });
  });

  it("backs up to this server's bucket without any saved settings", async () => {
    const user = await factories.createUser({ activeBackupProvider: "SERVER" });
    vi.mocked(uploadToServerBucket).mockResolvedValueOnce(`gs://acme-backups/users/${user.id}`);

    await expect(runBackup(user.id)).resolves.toBe(`gs://acme-backups/users/${user.id}`);
    expect(uploadToServerBucket).toHaveBeenCalledWith(user.id, expect.objectContaining({ json: expect.any(String) }));
    expect(await backupStatus(user.id)).toMatchObject({ lastBackupError: null });
  });

  it("needs a destination it can read", async () => {
    const none = await factories.createUser();
    await expect(runBackup(none.id)).rejects.toThrow("Set up a backup destination first.");

    const damaged = await factories.createUser({ activeBackupProvider: "GITHUB", encryptedBackupConfig: "v1.not.really.encrypted" });
    await expect(runBackup(damaged.id)).rejects.toThrow("Enter them again.");
    expect(await backupStatus(damaged.id)).toMatchObject({ lastBackupError: expect.stringContaining("Enter them again.") });
    expect(uploadToGitHub).not.toHaveBeenCalled();
  });
});

describe("backupAllUsers", () => {
  it("backs up everyone with a destination and counts failures", async () => {
    const healthy = await factories.createUser();
    await saveDestination(healthy.id);
    const broken = await factories.createUser();
    await saveDestination(broken.id, { ...GITHUB, repo: "deleted" });
    await factories.createUser();
    vi.mocked(uploadToGitHub).mockImplementation(async (config) => {
      if (config.repo === "deleted") throw new BackupError("Couldn't find kishore/deleted.");
      return LOCATION;
    });

    expect(await backupAllUsers()).toEqual({ succeeded: 1, failed: 1 });
    expect(uploadToGitHub).toHaveBeenCalledTimes(2);
    expect(await backupStatus(broken.id)).toMatchObject({ lastBackupError: "Couldn't find kishore/deleted." });
  });
});
