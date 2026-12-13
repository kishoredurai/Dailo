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
  db.select().from(workLogs).where(eq(workLogs.userId, userId)).orderBy(asc(workLogs.workDate), asc(workLogs.content));

type Entry = RestorableBackup["entries"][number];
const entry = (overrides: Partial<Entry>): Entry => ({
  id: crypto.randomUUID(),
  projectId: null,
  content: "Restored work",
  durationMinutes: 30,
  workDate: "2026-12-10",
  ...overrides,
});

const backupWith = (entries: Entry[], backupProjects: RestorableBackup["projects"] = []): RestorableBackup => ({
  format: "dailo-backup",
  version: 2,
  projects: backupProjects,
  entries,
});

describe("restoreBackup", () => {
  it("copies another account's backup without touching the original", async () => {
    const alice = await factories.createUser();
    const portal = await factories.createProject(alice.id, { name: "Client Portal", colorHex: "#6366f1" });
    await factories.createProject(alice.id, { name: "Old Site", isArchived: true });
    await factories.createWorkLog(alice.id, { projectId: portal.id, content: "- Auth", workDate: "2026-12-08", durationMinutes: 90 });
    await factories.createWorkLog(alice.id, { content: "Standup\n\nDaily sync", workDate: "2026-12-09" });
    const alicesEntries = await entriesOf(alice.id);
    const bob = await factories.createUser();

    expect(await restoreBackup(bob.id, await backupOf(alice.id))).toEqual({
      projectsAdded: 2,
      entriesAdded: 2,
      entriesMerged: 0,
      entriesSkipped: 0,
    });

    const bobsProjects = await projectsOf(bob.id);
    expect(bobsProjects.map((project) => [project.name, project.colorHex, project.isArchived])).toEqual([
      ["Client Portal", "#6366f1", false],
      ["Old Site", "#3b82f6", true],
    ]);
    expect(bobsProjects.map((project) => project.id)).not.toContain(portal.id);
    expect(await entriesOf(bob.id)).toEqual([
      expect.objectContaining({ content: "- Auth", projectId: bobsProjects[0].id, category: "PROJECT", durationMinutes: 90, workDate: "2026-12-08" }),
      expect.objectContaining({ content: "Standup\n\nDaily sync", projectId: null, category: "GENERAL" }),
    ]);
    expect(await entriesOf(alice.id)).toEqual(alicesEntries);
  });

  it("only adds what's missing when restoring into the same account", async () => {
    const user = await factories.createUser();
    const project = await factories.createProject(user.id);
    const kept = await factories.createWorkLog(user.id, { projectId: project.id, content: "Kept", workDate: "2026-12-10" });
    const deleted = await factories.createWorkLog(user.id, { projectId: project.id, content: "Deleted by mistake", workDate: "2026-12-11" });
    const backup = await backupOf(user.id);
    await db.delete(workLogs).where(eq(workLogs.id, deleted.id));

    expect(await restoreBackup(user.id, backup)).toEqual({ projectsAdded: 0, entriesAdded: 1, entriesMerged: 0, entriesSkipped: 1 });
    expect(await restoreBackup(user.id, backup)).toEqual({ projectsAdded: 0, entriesAdded: 0, entriesMerged: 0, entriesSkipped: 2 });
    expect((await entriesOf(user.id)).map((row) => [row.id, row.projectId, row.createdAt])).toEqual([
      [kept.id, project.id, kept.createdAt],
      [deleted.id, project.id, deleted.createdAt],
    ]);
  });

  it("adds to the entry already there for that project and day, once", async () => {
    const user = await factories.createUser();
    const existing = await factories.createWorkLog(user.id, { content: "Standup", durationMinutes: 15, workDate: "2026-12-10" });
    const backup = backupWith([entry({ content: "- Restored work", durationMinutes: 30, workDate: "2026-12-10" })]);

    expect(await restoreBackup(user.id, backup)).toEqual({ projectsAdded: 0, entriesAdded: 0, entriesMerged: 1, entriesSkipped: 0 });
    expect(await restoreBackup(user.id, backup)).toEqual({ projectsAdded: 0, entriesAdded: 0, entriesMerged: 0, entriesSkipped: 1 });
    expect(await entriesOf(user.id)).toEqual([
      expect.objectContaining({ id: existing.id, content: "Standup\n\n- Restored work", durationMinutes: 45 }),
    ]);
  });

  it("folds a version 1 backup's same-day entries for a project into one", async () => {
    const user = await factories.createUser();
    const parsed = parseBackup(
      JSON.stringify({
        format: "dailo-backup",
        version: 1,
        projects: [],
        entries: [
          { id: crypto.randomUUID(), projectId: null, title: "Standup", notes: null, durationMinutes: 15, workDate: "2026-12-10" },
          { id: crypto.randomUUID(), projectId: null, title: "Code review", notes: "PR #42", durationMinutes: 45, workDate: "2026-12-10" },
        ],
      }),
    );
    if (!parsed.ok) throw new Error(parsed.error);

    expect(await restoreBackup(user.id, parsed.data)).toEqual({ projectsAdded: 0, entriesAdded: 1, entriesMerged: 1, entriesSkipped: 0 });
    expect(await entriesOf(user.id)).toEqual([
      expect.objectContaining({ content: "Standup\n\nCode review\n\nPR #42", durationMinutes: 60 }),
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

    await restoreBackup(
      mallory.id,
      backupWith(
        [
          entry({ projectId: listed.id, content: "Points at the listed project" }),
          entry({ projectId: unlisted.id, content: "Points at an unlisted project" }),
        ],
        [{ id: listed.id, name: "Hijacked", colorHex: "#000000", isArchived: false }],
      ),
    );

    const [hijacked] = await projectsOf(mallory.id);
    expect(hijacked).toMatchObject({ name: "Hijacked" });
    expect(hijacked.id).not.toBe(listed.id);
    expect(await entriesOf(mallory.id)).toEqual([
      expect.objectContaining({ content: "Points at an unlisted project", projectId: null, category: "GENERAL" }),
      expect.objectContaining({ content: "Points at the listed project", projectId: hijacked.id, category: "PROJECT" }),
    ]);
    expect(await projectsOf(victim.id)).toEqual([
      expect.objectContaining({ id: listed.id, name: "Secret", colorHex: "#f43f5e" }),
      expect.objectContaining({ id: unlisted.id, name: "Unlisted" }),
    ]);
  });

  it("gives entries whose ids belong to another account new ids", async () => {
    const victim = await factories.createUser();
    const theirs = await factories.createWorkLog(victim.id, { content: "Victim's entry" });
    const mallory = await factories.createUser();

    await restoreBackup(mallory.id, backupWith([entry({ id: theirs.id, content: "Overwrite" })]));

    const [restored] = await entriesOf(mallory.id);
    expect(restored).toMatchObject({ content: "Overwrite" });
    expect(restored.id).not.toBe(theirs.id);
    expect(await entriesOf(victim.id)).toEqual([expect.objectContaining({ id: theirs.id, content: "Victim's entry" })]);
  });
});
