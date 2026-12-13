import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as factories from "@/test/factories";
import { GET } from "./route";

const call = (authorization?: string) =>
  GET(new Request("http://localhost/api/cron/reminders", { headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret-value");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/cron/reminders", () => {
  it("rejects callers without the exact bearer secret", async () => {
    for (const authorization of [undefined, "Bearer wrong", "s3cret-value", "Bearer s3cret-valu", "Bearer s3cret-value2"]) {
      expect((await call(authorization)).status).toBe(401);
    }
  });

  it("refuses everyone when no secret is configured", async () => {
    vi.stubEnv("CRON_SECRET", "");

    expect((await call("Bearer ")).status).toBe(401);
  });

  it("runs the dispatcher and reports what it sent", async () => {
    await factories.createUser({ reminderEnabled: false });

    const response = await call("Bearer s3cret-value");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ reminded: 0, push: { sent: 0, expired: 0, failed: 0 } });
  });
});
