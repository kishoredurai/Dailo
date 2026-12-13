import { describe, expect, it } from "vitest";
import { listDayLogs, listDayTotals } from "@/lib/queries/work-logs";
import * as factories from "@/test/factories";

describe("listDayLogs", () => {
  it("returns the day's entries in the order they were added, with their project", async () => {
    const alice = await factories.createUser();
    const portal = await factories.createProject(alice.id, { name: "Client Portal", colorHex: "#8b5cf6" });
    const legacy = await factories.createProject(alice.id, { name: "Legacy", isArchived: true });
    const first = await factories.createWorkLog(alice.id, { title: "Standup", workDate: "2026-12-13" });
    const second = await factories.createWorkLog(alice.id, {
      title: "Review PR",
      projectId: portal.id,
      workDate: "2026-12-13",
    });
    const third = await factories.createWorkLog(alice.id, { title: "Old", projectId: legacy.id, workDate: "2026-12-13" });
    await factories.createWorkLog(alice.id, { title: "Yesterday", workDate: "2026-12-12" });

    const logs = await listDayLogs(alice.id, "2026-12-13");

    expect(logs.map((log) => log.id)).toEqual([first.id, second.id, third.id]);
    expect(logs[0]).toMatchObject({ title: "Standup", project: null, workDate: "2026-12-13" });
    expect(logs[1].project).toEqual({ id: portal.id, name: "Client Portal", colorHex: "#8b5cf6", isArchived: false });
    expect(logs[2].project).toMatchObject({ id: legacy.id, isArchived: true });
  });

  it("never returns another user's entries", async () => {
    const alice = await factories.createUser();
    const bob = await factories.createUser();
    await factories.createWorkLog(bob.id, { workDate: "2026-12-13" });

    expect(await listDayLogs(alice.id, "2026-12-13")).toEqual([]);
  });
});

describe("listDayTotals", () => {
  it("totals logged and planned time per day within the range", async () => {
    const alice = await factories.createUser();
    const bob = await factories.createUser();
    await factories.createWorkLog(alice.id, { workDate: "2026-12-07", durationMinutes: 90, status: "DONE" });
    await factories.createWorkLog(alice.id, { workDate: "2026-12-07", durationMinutes: 30, status: "IN_PROGRESS" });
    await factories.createWorkLog(alice.id, { workDate: "2026-12-07", durationMinutes: 60, status: "TODO" });
    await factories.createWorkLog(alice.id, { workDate: "2026-12-13", durationMinutes: 15 });
    await factories.createWorkLog(alice.id, { workDate: "2026-12-14", durationMinutes: 999 });
    await factories.createWorkLog(bob.id, { workDate: "2026-12-07", durationMinutes: 999 });

    expect(await listDayTotals(alice.id, "2026-12-07", "2026-12-13")).toEqual([
      { workDate: "2026-12-07", loggedMinutes: 120, plannedMinutes: 60, count: 3 },
      { workDate: "2026-12-13", loggedMinutes: 15, plannedMinutes: 0, count: 1 },
    ]);
  });
});
