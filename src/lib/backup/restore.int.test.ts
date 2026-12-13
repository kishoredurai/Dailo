import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { projects, workLogs } from "@/db/schema";
import { exportUserData } from "@/lib/backup/exporter";
import { parseBackup, type RestorableBackup } from "@/lib/backup/format";
import { restoreBackup } from "@/lib/backup/restore";
import * as factories from "@/test/factories";

async function backupOf(userId: string): Promise<RestorableBackup> {
  const parsed = parseBackup(JSON.stringify(await exportUserData(userId)));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.data;
}

const projectsOf = (userId: string) => db.select().from(projects).where(eq(projects.userId, userId)).orderBy(asc(projects.name));
const entriesOf = (userId: string) =>
  db.select().from(workLogs).where(eq(workLogs.userId, userId)).orderBy(asc(workLogs.workDate), asc(workLogs.title));

const entry = (overrides: Partial<RestorableBackup["entries"][number]>): RestorableBackup["entries"][number] => ({
  id: crypto.randomUUID(),
  projectId: null,
  title: "Restored work",
  notes: null,
  status: "DONE",
  durationMinutes: 30,
  workDate: "2026-12-10",
  ...overrides,
});

describe("restoreBackup", () => {
  it("copies another account's backup without touching the original", async () => {
    const alice = await factories.createUser();
    const portal = await factories.createProject(alice.id, { name: "Client Portal", colorHex: "#6366f1" });
    await factories.createProject(alice.id, { name: "Old Site", isArchived: true });
    await factories.createWorkLog(alice.id, { projectId: portal.id, title: "Auth", workDate: "2026-12-08", durationMinutes: 90 });
    await factories.createWorkLog(alice.id, { title: "Standup", notes: "Daily sync", status: "IN_PROGRESS", workDate: "2026-12-09" });
    const alicesEntries = await entriesOf(alice.id);
    const bob = await factories.createUser();

    expect(await restoreBackup(bob.id, await backupOf(alice.id))).toEqual({ projectsAdded: 2, entriesAdded: 2, entriesSkipped: 0 });

    const bobsProjects = await projectsOf(bob.id);
    expect(bobsProjects.map((project) => [project.name, project.colorHex, project.isArchived])).toEqual([
      ["Client Portal", "#6366f1", false],
      ["Old Site", "#3b82f6", true],
    ]);
    expect(bobsProjects.map((project) => project.id)).not.toContain(portal.id);
    expect(await entriesOf(bob.id)).toEqual([
      expect.objectContaining({ title: "Auth", projectId: bobsProjects[0].id, category: "PROJECT", durationMinutes: 90, workDate: "2026-12-08" }),
      expect.objectContaining({ title: "Standup", projectId: null, category: "GENERAL", notes: "Daily sync", status: "IN_PROGRESS" }),
    ]);
    expect(await entriesOf(alice.id)).toEqual(alicesEntries);
  });

  it("only adds what's missing when restoring into the same account", async () => {
    const user = await factories.createUser();
    const project = await factories.createProject(user.id);
    const kept = await factories.createWorkLog(user.id, { projectId: project.id, title: "Kept" });
    const deleted = await factories.createWorkLog(user.id, { projectId: project.id, title: "Deleted by mistake" });
    const backup = await backupOf(user.id);
    await db.delete(workLogs).where(eq(workLogs.id, deleted.id));

    expect(await restoreBackup(user.id, backup)).toEqual({ projectsAdded: 0, entriesAdded: 1, entriesSkipped: 1 });
    expect(await restoreBackup(user.id, backup)).toEqual({ projectsAdded: 0, entriesAdded: 0, entriesSkipped: 2 });
    expect((await entriesOf(user.id)).map((row) => [row.id, row.projectId, row.createdAt])).toEqual([
      [deleted.id, project.id, deleted.createdAt],
      [kept.id, project.id, kept.createdAt],
    ]);
  });

  it("files entries under an existing project with the same name", async () => {
    const alice = await factories.createUser();
    const alicesPortal = await factories.createProject(alice.id, { name: "Client Portal" });
    await factories.createWorkLog(alice.id, { projectId: alicesPortal.id });
    const bob = await factories.createUser();
    const bobsPortal = await factories.createProject(bob.id, { name: "client portal" });

    expect(await restoreBackup(bob.id, await backupOf(alice.id))).toMatchObject({ projectsAdded: 0, entriesAdded: 1 });
    expect(await entriesOf(bob.id)).toEqual([expect.objectContaining({ projectId: bobsPortal.id })]);
  });

  it("never links entries to another account's projects", async () => {
    const victim = await factories.createUser();
    const listed = await factories.createProject(victim.id, { name: "Secret", colorHex: "#f43f5e" });
    const unlisted = await factories.createProject(victim.id, { name: "Unlisted" });
    const mallory = await factories.createUser();

    await restoreBackup(mallory.id, {
      format: "dailo-backup",
      version: 1,
      projects: [{ id: listed.id, name: "Hijacked", colorHex: "#000000", isArchived: false }],
      entries: [
        entry({ projectId: listed.id, title: "Points at the listed project" }),
        entry({ projectId: unlisted.id, title: "Points at an unlisted project" }),
      ],
    });

    const [hijacked] = await projectsOf(mallory.id);
    expect(hijacked).toMatchObject({ name: "Hijacked" });
    expect(hijacked.id).not.toBe(listed.id);
    expect(await entriesOf(mallory.id)).toEqual([
      expect.objectContaining({ title: "Points at an unlisted project", projectId: null, category: "GENERAL" }),
      expect.objectContaining({ title: "Points at the listed project", projectId: hijacked.id, category: "PROJECT" }),
    ]);
    expect(await projectsOf(victim.id)).toEqual([
      expect.objectContaining({ id: listed.id, name: "Secret", colorHex: "#f43f5e" }),
      expect.objectContaining({ id: unlisted.id, name: "Unlisted" }),
    ]);
  });

  it("gives entries whose ids belong to another account new ids", async () => {
    const victim = await factories.createUser();
    const theirs = await factories.createWorkLog(victim.id, { title: "Victim's entry" });
    const mallory = await factories.createUser();

    await restoreBackup(mallory.id, { format: "dailo-backup", version: 1, projects: [], entries: [entry({ id: theirs.id, title: "Overwrite" })] });

    const [restored] = await entriesOf(mallory.id);
    expect(restored).toMatchObject({ title: "Overwrite" });
    expect(restored.id).not.toBe(theirs.id);
    expect(await entriesOf(victim.id)).toEqual([expect.objectContaining({ id: theirs.id, title: "Victim's entry" })]);
  });
});
