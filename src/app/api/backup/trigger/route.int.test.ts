import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { users } from "@/db/schema";
import { uploadToGitHub } from "@/lib/backup/providers/github";
import { BackupError } from "@/lib/backup/run";
import { encryptJson } from "@/lib/crypto";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";
import { POST } from "./route";

vi.mock("@/lib/backup/providers/github", () => ({
  uploadToGitHub: vi.fn(async () => "github.com/kishore/backups"),
  testGitHub: vi.fn(),
}));

const post = (headers: Record<string, string> = {}) =>
  POST(new Request("http://localhost:3000/api/backup/trigger", { method: "POST", headers }));

async function userWithDestination() {
  const user = await factories.createUser();
  await db
    .update(users)
    .set({
      activeBackupProvider: "GITHUB",
      encryptedBackupConfig: encryptJson({ token: "ghp_test", owner: "kishore", repo: "backups", branch: "" }, user.id),
    })
    .where(eq(users.id, user.id));
  signInAs(user);
  return user;
}

describe("POST /api/backup/trigger", () => {
  it("needs a signed-in user from this site", async () => {
    expect((await post()).status).toBe(401);

    await userWithDestination();
    const crossSite = await post({ origin: "https://evil.example", "x-forwarded-host": "localhost:3000" });
    expect(crossSite.status).toBe(403);
    expect(uploadToGitHub).not.toHaveBeenCalled();
  });

  it("backs up now and says where to", async () => {
    const user = await userWithDestination();

    const response = await post({ origin: "http://localhost:3000", "x-forwarded-host": "localhost:3000" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ location: "github.com/kishore/backups" });
    const [row] = await db.select({ lastBackupAt: users.lastBackupAt }).from(users).where(eq(users.id, user.id));
    expect(row.lastBackupAt).toBeInstanceOf(Date);
  });

  it("passes on why the backup failed", async () => {
    await userWithDestination();
    vi.mocked(uploadToGitHub).mockRejectedValueOnce(new BackupError("GitHub rejected the token."));

    const response = await post();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "GitHub rejected the token." });
  });
});
