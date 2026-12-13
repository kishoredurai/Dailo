import { describe, expect, it } from "vitest";
import { weeklyRollup } from "@/lib/queries/weekly";
import { listLogsInRange } from "@/lib/queries/work-logs";
import { rollupEntries, type WeeklyRollupCell } from "@/lib/weekly";
import * as factories from "@/test/factories";

const byKey = (cells: WeeklyRollupCell[]) =>
  [...cells].sort((a, b) =>
    `${a.workDate}|${a.project?.id ?? ""}`.localeCompare(`${b.workDate}|${b.project?.id ?? ""}`),
  );

describe("weeklyRollup", () => {
  it("matches the in-memory rollup of the same entries", async () => {
    const alice = await factories.createUser();
    const portal = await factories.createProject(alice.id, { name: "Client Portal" });
    const legacy = await factories.createProject(alice.id, { name: "Legacy", isArchived: true });
    const log = (overrides: Parameters<typeof factories.createWorkLog>[1]) => factories.createWorkLog(alice.id, overrides);
    await log({ projectId: portal.id, workDate: "2026-12-07", durationMinutes: 150 });
    await log({ projectId: portal.id, workDate: "2026-12-07", durationMinutes: 30, status: "IN_PROGRESS" });
    await log({ projectId: portal.id, workDate: "2026-12-13", durationMinutes: 60, status: "TODO" });
    await log({ projectId: legacy.id, workDate: "2026-12-09", durationMinutes: 20 });
    await log({ workDate: "2026-12-11", durationMinutes: 15 });
    await log({ workDate: "2026-12-14", durationMinutes: 999 });

    const cells = await weeklyRollup(alice.id, "2026-12-07", "2026-12-13");
    const entries = await listLogsInRange(alice.id, "2026-12-07", "2026-12-13");

    expect(byKey(cells)).toEqual(byKey(rollupEntries(entries)));
    expect(cells).toContainEqual({
      project: { id: portal.id, name: "Client Portal", colorHex: portal.colorHex, isArchived: false },
      workDate: "2026-12-07",
      loggedMinutes: 180,
      plannedMinutes: 0,
      count: 2,
    });
    expect(cells).toHaveLength(4);
  });

  it("only includes the user's own entries and treats foreign project links as general work", async () => {
    const alice = await factories.createUser();
    const bob = await factories.createUser();
    const bobsProject = await factories.createProject(bob.id);
    await factories.createWorkLog(bob.id, { workDate: "2026-12-08", durationMinutes: 999 });
    await factories.createWorkLog(alice.id, { projectId: bobsProject.id, workDate: "2026-12-08", durationMinutes: 30 });

    expect(await weeklyRollup(alice.id, "2026-12-07", "2026-12-13")).toEqual([
      { project: null, workDate: "2026-12-08", loggedMinutes: 30, plannedMinutes: 0, count: 1 },
    ]);
  });
});
