import { describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { GET as ready } from "./ready/route";
import { GET as live } from "./route";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

describe("health probes", () => {
  it("answers liveness without the database", async () => {
    const execute = vi.spyOn(db, "execute");

    const response = await live();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(execute).not.toHaveBeenCalled();
    execute.mockRestore();
  });

  it("is ready while the database answers, and not otherwise", async () => {
    const ok = await ready();
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");

    const execute = vi.spyOn(db, "execute").mockRejectedValueOnce(new Error("connect ECONNREFUSED"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const down = await ready();
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ status: "unavailable" });
    execute.mockRestore();
  });
});
