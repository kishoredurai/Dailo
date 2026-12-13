import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { workLogs } from "@/db/schema";
import { createWorkLog, deleteWorkLog, setWorkLogStatus, updateWorkLog } from "@/lib/actions/work-logs";
import type { CurrentUser } from "@/lib/session";
import type { TaskStatus, WorkLogInput } from "@/lib/work-logs";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";

const NOT_FOUND = "That entry no longer exists.";

const entry = {
  title: "Fix login redirect",
  notes: null,
  projectId: null,
  status: "DONE",
  durationMinutes: 45,
  workDate: "2026-12-13",
} satisfies WorkLogInput;

let alice: CurrentUser;
let bob: CurrentUser;

beforeEach(async () => {
  alice = await factories.createUser({ name: "Alice" });
  bob = await factories.createUser({ name: "Bob" });
  signInAs(alice);
});

async function findLog(id: string) {
  const [row] = await db.select().from(workLogs).where(eq(workLogs.id, id));
  return row;
}

describe("createWorkLog", () => {
  it("records general work when no project is given", async () => {
    const result = await createWorkLog(entry);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await findLog(result.data.id)).toMatchObject({
      userId: alice.id,
      category: "GENERAL",
      projectId: null,
      title: "Fix login redirect",
      status: "DONE",
      durationMinutes: 45,
      workDate: "2026-12-13",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("records project work against the user's own projects, archived ones included", async () => {
    const project = await factories.createProject(alice.id, { isArchived: true });

    const result = await createWorkLog({ ...entry, projectId: project.id });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await findLog(result.data.id)).toMatchObject({ category: "PROJECT", projectId: project.id });
  });

  it("refuses another user's project", async () => {
    const bobs = await factories.createProject(bob.id);

    expect(await createWorkLog({ ...entry, projectId: bobs.id })).toMatchObject({
      ok: false,
      error: "That project isn't available.",
    });
    expect(await db.select().from(workLogs)).toHaveLength(0);
  });

  it("validates the title, duration and date", async () => {
    expect(await createWorkLog({ ...entry, title: "   " })).toMatchObject({
      ok: false,
      error: "Describe what you worked on.",
    });
    expect(await createWorkLog({ ...entry, durationMinutes: 24 * 60 + 1 })).toMatchObject({
      ok: false,
      error: "A single entry can't exceed 24 hours.",
    });
    expect(await createWorkLog({ ...entry, workDate: "2026-02-30" })).toMatchObject({
      ok: false,
      error: "Pick a valid date.",
    });
    expect(await db.select().from(workLogs)).toHaveLength(0);
  });

  it("uses the client's id and treats a retry with the same id as success", async () => {
    const id = crypto.randomUUID();

    expect(await createWorkLog(entry, id)).toEqual({ ok: true, data: { id } });
    expect(await createWorkLog(entry, id)).toEqual({ ok: true, data: { id } });
    expect(await db.select().from(workLogs)).toHaveLength(1);
  });

  it("refuses a client id that belongs to another user's entry", async () => {
    const bobsLog = await factories.createWorkLog(bob.id, { title: "Bob's work" });

    expect((await createWorkLog(entry, bobsLog.id)).ok).toBe(false);
    expect(await findLog(bobsLog.id)).toMatchObject({ userId: bob.id, title: "Bob's work" });
  });

  it("rejects a malformed client id", async () => {
    expect((await createWorkLog(entry, "temp-123")).ok).toBe(false);
    expect(await db.select().from(workLogs)).toHaveLength(0);
  });

  it("stores blank notes as null and trims the rest", async () => {
    const blank = await createWorkLog({ ...entry, notes: "   " });
    const filled = await createWorkLog({ ...entry, notes: "  PR #42  " });

    if (!blank.ok || !filled.ok) throw new Error("expected both entries to save");
    expect(await findLog(blank.data.id)).toMatchObject({ notes: null });
    expect(await findLog(filled.data.id)).toMatchObject({ notes: "PR #42" });
  });
});

describe("updateWorkLog", () => {
  it("moves an entry between project and general work", async () => {
    const project = await factories.createProject(alice.id);
    const log = await factories.createWorkLog(alice.id);

    expect(await updateWorkLog(log.id, { ...entry, projectId: project.id, title: "Renamed" })).toEqual({
      ok: true,
      data: null,
    });
    expect(await findLog(log.id)).toMatchObject({ category: "PROJECT", projectId: project.id, title: "Renamed" });

    expect((await updateWorkLog(log.id, { ...entry, projectId: null })).ok).toBe(true);
    expect(await findLog(log.id)).toMatchObject({ category: "GENERAL", projectId: null });
  });

  it("cannot edit another user's entry", async () => {
    const bobsLog = await factories.createWorkLog(bob.id, { title: "Bob's work" });

    expect(await updateWorkLog(bobsLog.id, { ...entry, title: "Edited" })).toEqual({ ok: false, error: NOT_FOUND });
    expect(await findLog(bobsLog.id)).toMatchObject({ title: "Bob's work" });
  });
});

describe("setWorkLogStatus", () => {
  it("changes the status", async () => {
    const log = await factories.createWorkLog(alice.id, { status: "TODO" });

    expect((await setWorkLogStatus(log.id, "IN_PROGRESS")).ok).toBe(true);
    expect(await findLog(log.id)).toMatchObject({ status: "IN_PROGRESS" });
  });

  it("rejects unknown statuses", async () => {
    const log = await factories.createWorkLog(alice.id, { status: "TODO" });

    expect((await setWorkLogStatus(log.id, "BLOCKED" as TaskStatus)).ok).toBe(false);
    expect(await findLog(log.id)).toMatchObject({ status: "TODO" });
  });

  it("cannot change another user's entry", async () => {
    const bobsLog = await factories.createWorkLog(bob.id, { status: "TODO" });

    expect(await setWorkLogStatus(bobsLog.id, "DONE")).toEqual({ ok: false, error: NOT_FOUND });
    expect(await findLog(bobsLog.id)).toMatchObject({ status: "TODO" });
  });
});

describe("deleteWorkLog", () => {
  it("deletes the user's own entry", async () => {
    const log = await factories.createWorkLog(alice.id);

    expect(await deleteWorkLog(log.id)).toEqual({ ok: true, data: null });
    expect(await findLog(log.id)).toBeUndefined();
  });

  it("cannot delete another user's entry", async () => {
    const bobsLog = await factories.createWorkLog(bob.id);

    expect(await deleteWorkLog(bobsLog.id)).toEqual({ ok: false, error: NOT_FOUND });
    expect(await findLog(bobsLog.id)).toBeDefined();
  });
});
