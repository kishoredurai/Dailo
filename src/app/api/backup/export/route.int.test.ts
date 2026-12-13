import { describe, expect, it } from "vitest";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";
import { GET } from "./route";

describe("GET /api/backup/export", () => {
  it("needs a signed-in user", async () => {
    expect((await GET()).status).toBe(401);
  });

  it("downloads the signed-in user's backup as JSON", async () => {
    const user = await factories.createUser();
    await factories.createWorkLog(user.id, { content: "Mine" });
    const other = await factories.createUser();
    await factories.createWorkLog(other.id, { content: "Someone else's" });
    signInAs(user);

    const response = await GET();

    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="dailo-backup-\d{4}-\d{2}-\d{2}\.json"$/);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const backup = await response.json();
    expect(backup).toMatchObject({ format: "dailo-backup", version: 2, account: { email: user.email } });
    expect(backup.entries).toEqual([expect.objectContaining({ content: "Mine" })]);
  });
});
