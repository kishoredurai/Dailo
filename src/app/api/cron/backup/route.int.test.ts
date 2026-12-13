import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const call = (authorization?: string) =>
  GET(new Request("http://localhost/api/cron/backup", { headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret-value");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/cron/backup", () => {
  it("rejects callers without the cron secret", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
  });

  it("reports how many backups ran", async () => {
    const response = await call("Bearer s3cret-value");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ succeeded: 0, failed: 0 });
  });
});
