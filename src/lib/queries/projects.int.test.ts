import { describe, expect, it } from "vitest";
import { listActiveProjects, listProjectsWithStats } from "@/lib/queries/projects";
import * as factories from "@/test/factories";

describe("listProjectsWithStats", () => {
  it("totals logged time per project and leaves planned TODO time out", async () => {
    const alice = await factories.createUser();
    const portal = await factories.createProject(alice.id, { name: "Client Portal" });
    const legacy = await factories.createProject(alice.id, { name: "legacy", isArchived: true });
    const beta = await factories.createProject(alice.id, { name: "Beta" });
    const log = (overrides: Parameters<typeof factories.createWorkLog>[1]) =>
      factories.createWorkLog(alice.id, { projectId: portal.id, ...overrides });
    await log({ durationMinutes: 30, workDate: "2026-12-01", status: "DONE" });
    await log({ durationMinutes: 150, workDate: "2026-12-07", status: "DONE" });
    await log({ durationMinutes: 90, workDate: "2026-12-11", status: "IN_PROGRESS" });
    await log({ durationMinutes: 60, workDate: "2026-12-13", status: "TODO" });
    await factories.createWorkLog(alice.id, { projectId: legacy.id, durationMinutes: 240, workDate: "2026-11-20" });

    const stats = await listProjectsWithStats(alice.id, "2026-12-07");

    expect(stats.map((project) => project.name)).toEqual(["Beta", "Client Portal", "legacy"]);
    expect(stats.find((project) => project.id === portal.id)).toMatchObject({
      weekMinutes: 240,
      totalMinutes: 270,
      logCount: 4,
      lastWorkedOn: "2026-12-11",
      isArchived: false,
    });
    expect(stats.find((project) => project.id === legacy.id)).toMatchObject({
      weekMinutes: 0,
      totalMinutes: 240,
      isArchived: true,
    });
    expect(stats.find((project) => project.id === beta.id)).toMatchObject({
      weekMinutes: 0,
      totalMinutes: 0,
      logCount: 0,
      lastWorkedOn: null,
    });
  });

  it("only counts the owner's entries and only returns the owner's projects", async () => {
    const alice = await factories.createUser();
    const bob = await factories.createUser();
    const portal = await factories.createProject(alice.id, { name: "Client Portal" });
    await factories.createProject(bob.id, { name: "Bob's Project" });
    await factories.createWorkLog(bob.id, { projectId: portal.id, durationMinutes: 999 });

    const stats = await listProjectsWithStats(alice.id, "2026-12-07");

    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ id: portal.id, totalMinutes: 0, logCount: 0 });
  });
});

describe("listActiveProjects", () => {
  it("returns non-archived projects sorted case-insensitively", async () => {
    const alice = await factories.createUser();
    await factories.createProject(alice.id, { name: "mobile App" });
    await factories.createProject(alice.id, { name: "Archived One", isArchived: true });
    await factories.createProject(alice.id, { name: "Client Portal" });

    const active = await listActiveProjects(alice.id);

    expect(active.map((project) => project.name)).toEqual(["Client Portal", "mobile App"]);
  });
});
