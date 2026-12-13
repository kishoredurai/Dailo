import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { projects, workLogs } from "@/db/schema";
import { createProject, deleteProject, setProjectArchived, updateProject } from "@/lib/actions/projects";
import type { CurrentUser } from "@/lib/session";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";

const DUPLICATE = "You already have a project with this name.";
const NOT_FOUND = "That project no longer exists.";

let alice: CurrentUser;
let bob: CurrentUser;

beforeEach(async () => {
  alice = await factories.createUser({ name: "Alice" });
  bob = await factories.createUser({ name: "Bob" });
  signInAs(alice);
});

async function findProject(id: string) {
  const [row] = await db.select().from(projects).where(eq(projects.id, id));
  return row;
}

describe("createProject", () => {
  it("creates a project owned by the signed-in user", async () => {
    const result = await createProject({ name: "  Client Portal ", colorHex: "#8B5CF6" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await findProject(result.data.id)).toMatchObject({
      userId: alice.id,
      name: "Client Portal",
      colorHex: "#8b5cf6",
      isArchived: false,
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("rejects a name that would share an @handle with an existing project", async () => {
    await factories.createProject(alice.id, { name: "Client Portal" });

    const result = await createProject({ name: "client-portal!", colorHex: "#3b82f6" });

    expect(result).toMatchObject({ ok: false, error: DUPLICATE, fieldErrors: { name: [DUPLICATE] } });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("lets different users reuse a project name", async () => {
    await factories.createProject(bob.id, { name: "Client Portal" });

    expect((await createProject({ name: "Client Portal", colorHex: "#3b82f6" })).ok).toBe(true);
  });

  it("returns field errors for invalid input", async () => {
    const result = await createProject({ name: "   ", colorHex: "blue" });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fieldErrors?.name).toBeDefined();
    expect(result.fieldErrors?.colorHex).toBeDefined();
  });
});

describe("updateProject", () => {
  it("renames and recolors a project", async () => {
    const project = await factories.createProject(alice.id, { name: "Portal" });

    expect(await updateProject(project.id, { name: "Client Portal", colorHex: "#10b981" })).toEqual({
      ok: true,
      data: null,
    });
    expect(await findProject(project.id)).toMatchObject({ name: "Client Portal", colorHex: "#10b981" });
  });

  it("allows saving a project under its current name", async () => {
    const project = await factories.createProject(alice.id, { name: "Client Portal" });

    expect((await updateProject(project.id, { name: "Client Portal", colorHex: "#f97316" })).ok).toBe(true);
  });

  it("rejects renaming onto another project's handle", async () => {
    await factories.createProject(alice.id, { name: "Mobile App" });
    const project = await factories.createProject(alice.id, { name: "Portal" });

    expect(await updateProject(project.id, { name: "mobile app", colorHex: "#3b82f6" })).toMatchObject({
      ok: false,
      error: DUPLICATE,
    });
  });

  it("cannot change another user's project", async () => {
    const bobs = await factories.createProject(bob.id, { name: "Secret" });

    expect(await updateProject(bobs.id, { name: "Mine now", colorHex: "#000000" })).toEqual({
      ok: false,
      error: NOT_FOUND,
    });
    expect(await findProject(bobs.id)).toMatchObject({ name: "Secret" });
  });

  it("treats a malformed id as missing", async () => {
    expect(await updateProject("not-a-uuid", { name: "Portal", colorHex: "#3b82f6" })).toEqual({
      ok: false,
      error: NOT_FOUND,
    });
  });
});

describe("setProjectArchived", () => {
  it("archives and restores a project", async () => {
    const project = await factories.createProject(alice.id);

    expect((await setProjectArchived(project.id, true)).ok).toBe(true);
    expect(await findProject(project.id)).toMatchObject({ isArchived: true });

    expect((await setProjectArchived(project.id, false)).ok).toBe(true);
    expect(await findProject(project.id)).toMatchObject({ isArchived: false });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("cannot archive another user's project", async () => {
    const bobs = await factories.createProject(bob.id);

    expect(await setProjectArchived(bobs.id, true)).toEqual({ ok: false, error: NOT_FOUND });
    expect(await findProject(bobs.id)).toMatchObject({ isArchived: false });
  });
});

describe("deleteProject", () => {
  it("deletes the project and keeps its entries as general work", async () => {
    const project = await factories.createProject(alice.id);
    const log = await factories.createWorkLog(alice.id, { projectId: project.id });

    expect(await deleteProject(project.id)).toEqual({ ok: true, data: null });

    expect(await findProject(project.id)).toBeUndefined();
    const [row] = await db.select().from(workLogs).where(eq(workLogs.id, log.id));
    expect(row).toMatchObject({ projectId: null, category: "GENERAL", content: log.content });
  });

  it("folds the project's entry into the general entry on days that already have one", async () => {
    const project = await factories.createProject(alice.id);
    const general = await factories.createWorkLog(alice.id, { workDate: "2026-12-11", content: "Standup", durationMinutes: 15 });
    const sameDay = await factories.createWorkLog(alice.id, {
      projectId: project.id,
      workDate: "2026-12-11",
      content: "- Shipped the portal",
      durationMinutes: 120,
    });
    const otherDay = await factories.createWorkLog(alice.id, { projectId: project.id, workDate: "2026-12-12" });
    const bobsGeneral = await factories.createWorkLog(bob.id, { workDate: "2026-12-11", content: "Bob's day" });

    expect((await deleteProject(project.id)).ok).toBe(true);

    const rows = await db.select().from(workLogs);
    expect(rows).toHaveLength(3);
    expect(rows.find((row) => row.id === general.id)).toMatchObject({
      content: "Standup\n\n- Shipped the portal",
      durationMinutes: 135,
    });
    expect(rows.find((row) => row.id === sameDay.id)).toBeUndefined();
    expect(rows.find((row) => row.id === otherDay.id)).toMatchObject({ projectId: null, category: "GENERAL" });
    expect(rows.find((row) => row.id === bobsGeneral.id)).toMatchObject({ content: "Bob's day" });
  });

  it("cannot delete another user's project", async () => {
    const bobs = await factories.createProject(bob.id);
    const bobsLog = await factories.createWorkLog(bob.id, { projectId: bobs.id });

    expect(await deleteProject(bobs.id)).toEqual({ ok: false, error: NOT_FOUND });

    expect(await findProject(bobs.id)).toBeDefined();
    const [row] = await db.select().from(workLogs).where(eq(workLogs.id, bobsLog.id));
    expect(row).toMatchObject({ projectId: bobs.id, category: "PROJECT" });
  });
});
