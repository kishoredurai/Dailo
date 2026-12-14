import { beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/reports/export/route";
import type { CurrentUser } from "@/lib/session";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";

const download = (query: string) => GET(new Request(`http://localhost:3000/api/reports/export?${query}`));

let alice: CurrentUser;

beforeEach(async () => {
  alice = await factories.createUser({ name: "Alice" });
  signInAs(alice);
});

describe("GET /api/reports/export", () => {
  it("downloads only the signed-in user's entries on the days asked for", async () => {
    const project = await factories.createProject(alice.id, { name: "Client Portal" });
    await factories.createWorkLog(alice.id, { workDate: "2026-12-14", projectId: project.id, content: "Shipped", durationMinutes: 480 });
    await factories.createWorkLog(alice.id, { workDate: "2026-12-21", content: "Next week" });
    const bob = await factories.createUser({ name: "Bob" });
    await factories.createWorkLog(bob.id, { workDate: "2026-12-14", content: "Bob's work" });

    const response = await download("from=2026-12-14&to=2026-12-20&format=csv");
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="dailo-report-2026-12-14-to-2026-12-20.csv"',
    );
    expect(body).toContain("2026-12-14,Mon,Client Portal,8,Shipped,,");
    expect(body).not.toContain("Next week");
    expect(body).not.toContain("Bob's work");
  });

  it("downloads Markdown", async () => {
    await factories.createWorkLog(alice.id, { workDate: "2026-12-14", content: "Shipped", durationMinutes: 60 });

    const response = await download("from=2026-12-01&to=2026-12-31&format=md");

    expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(await response.text()).toMatch(/^# December 2026\n\n\*\*Logged:\*\* 1h/);
  });

  it("explains what's wrong with the days asked for", async () => {
    const response = await download("from=2026-12-20&to=2026-12-14&format=md");

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "The first day can't be after the last." });
  });

  it("needs a signed-in user", async () => {
    signInAs(null);

    expect((await download("from=2026-12-14&to=2026-12-20&format=md")).status).toBe(401);
  });
});
