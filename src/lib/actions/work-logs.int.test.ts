import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { workLogs } from "@/db/schema";
import { deleteWorkLog, getDayEntries, logWork, undoLogWork, updateWorkLog } from "@/lib/actions/work-logs";
import type { CurrentUser } from "@/lib/session";
import type { EntryAddition } from "@/lib/work-logs";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";

const NOT_FOUND = "That entry no longer exists.";
const OUTSIDE_WINDOW = "Pick a day no more than 14 days before or after today.";
const READ_ONLY = "Entries more than 14 days before or after today are read-only.";
/** Monday, December 14 in Asia/Kolkata, the test users' time zone. */
const NOW = new Date("2026-12-14T06:00:00Z");

const work = {
  content: "- Fixed the login redirect",
  projectId: null,
  durationMinutes: 45,
  workDate: "2026-12-13",
} satisfies EntryAddition;

let alice: CurrentUser;
let bob: CurrentUser;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  alice = await factories.createUser({ name: "Alice" });
  bob = await factories.createUser({ name: "Bob" });
  signInAs(alice);
});

afterEach(() => {
  vi.useRealTimers();
});

async function findLog(id: string) {
  const [row] = await db.select().from(workLogs).where(eq(workLogs.id, id));
  return row;
}

describe("logWork", () => {
  it("starts the day's general entry when there is none", async () => {
    const result = await logWork(work);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ previous: null, next: { content: work.content, durationMinutes: 45 } });
    expect(await findLog(result.data.id)).toMatchObject({
      userId: alice.id,
      category: "GENERAL",
      projectId: null,
      content: "- Fixed the login redirect",
      durationMinutes: 45,
      workDate: "2026-12-13",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("adds to the entry the project already has that day", async () => {
    const project = await factories.createProject(alice.id);
    const first = await logWork({ ...work, projectId: project.id });
    const second = await logWork({ ...work, projectId: project.id, content: "1. Reviewed PR #42", durationMinutes: 30 });

    if (!first.ok || !second.ok) throw new Error("expected both additions to save");
    expect(second.data.id).toBe(first.data.id);
    expect(second.data.previous).toEqual({ content: work.content, durationMinutes: 45 });
    expect(await db.select().from(workLogs)).toHaveLength(1);
    expect(await findLog(first.data.id)).toMatchObject({
      category: "PROJECT",
      content: "- Fixed the login redirect\n\n1. Reviewed PR #42",
      durationMinutes: 75,
    });
  });

  it("keeps projects, general work and days apart", async () => {
    const project = await factories.createProject(alice.id);

    await logWork(work);
    await logWork({ ...work, projectId: project.id });
    await logWork({ ...work, workDate: "2026-12-12" });

    expect(await db.select().from(workLogs)).toHaveLength(3);
  });

  it("keeps each user's entries to themselves", async () => {
    await factories.createWorkLog(bob.id, { workDate: work.workDate, content: "Bob's work" });

    const result = await logWork(work);

    expect(result.ok && result.data.previous).toBeNull();
    expect(await db.select().from(workLogs)).toHaveLength(2);
  });

  it("accepts the user's archived projects but not another user's projects", async () => {
    const archived = await factories.createProject(alice.id, { isArchived: true });
    const bobs = await factories.createProject(bob.id);

    expect((await logWork({ ...work, projectId: archived.id })).ok).toBe(true);
    expect(await logWork({ ...work, projectId: bobs.id })).toMatchObject({
      ok: false,
      error: "That project isn't available.",
    });
    expect(await db.select().from(workLogs)).toHaveLength(1);
  });

  it("validates the text, time and date", async () => {
    expect(await logWork({ ...work, content: "  \n " })).toMatchObject({
      ok: false,
      error: "Describe what you worked on.",
    });
    expect(await logWork({ ...work, durationMinutes: 24 * 60 + 1 })).toMatchObject({
      ok: false,
      error: "A single entry can't exceed 24 hours.",
    });
    expect(await logWork({ ...work, workDate: "2026-02-30" })).toMatchObject({ ok: false, error: "Pick a valid date." });
    expect(await db.select().from(workLogs)).toHaveLength(0);
  });

  it("can add just time to an existing entry, but not nothing at all", async () => {
    const existing = await factories.createWorkLog(alice.id, { workDate: work.workDate, content: "Standup", durationMinutes: 15 });

    expect((await logWork({ ...work, content: "", durationMinutes: 30 })).ok).toBe(true);
    expect(await findLog(existing.id)).toMatchObject({ content: "Standup", durationMinutes: 45 });
    expect(await logWork({ ...work, content: " ", durationMinutes: 0 })).toMatchObject({
      ok: false,
      error: "Write something or add time first.",
    });
  });

  it("refuses an addition that would take the entry past 24 hours", async () => {
    const existing = await factories.createWorkLog(alice.id, { workDate: work.workDate, durationMinutes: 23 * 60 });

    expect(await logWork({ ...work, durationMinutes: 90 })).toMatchObject({
      ok: false,
      error: "That would put the entry over 24 hours.",
    });
    expect(await findLog(existing.id)).toMatchObject({ content: "Did some work", durationMinutes: 23 * 60 });
  });

  it("uses the client's id for a new entry and treats a retry as already done", async () => {
    const id = crypto.randomUUID();

    expect(await logWork(work, id)).toMatchObject({ ok: true, data: { id, previous: null } });
    expect(await logWork(work, id)).toMatchObject({ ok: true, data: { id, previous: null } });
    expect(await db.select().from(workLogs)).toHaveLength(1);
    expect(await findLog(id)).toMatchObject({ content: work.content, durationMinutes: 45 });
  });

  it("refuses a client id that belongs to another user's entry", async () => {
    const bobsLog = await factories.createWorkLog(bob.id, { content: "Bob's work" });

    expect((await logWork(work, bobsLog.id)).ok).toBe(false);
    expect(await findLog(bobsLog.id)).toMatchObject({ userId: bob.id, content: "Bob's work" });
  });

  it("rejects a malformed client id", async () => {
    expect((await logWork(work, "temp-123")).ok).toBe(false);
    expect((await logWork(work, crypto.randomUUID(), "change-1")).ok).toBe(false);
    expect(await db.select().from(workLogs)).toHaveLength(0);
  });

  it("adds to an existing entry only once when the same change is sent again", async () => {
    const existing = await factories.createWorkLog(alice.id, { workDate: work.workDate, content: "Standup", durationMinutes: 15 });
    const changeId = crypto.randomUUID();

    expect((await logWork(work, changeId, changeId)).ok).toBe(true);
    expect(await logWork(work, changeId, changeId)).toMatchObject({ ok: true, data: { id: existing.id } });
    expect(await findLog(existing.id)).toMatchObject({ content: "Standup\n\n- Fixed the login redirect", durationMinutes: 60 });
  });

  it("can send a change again once what stopped it is fixed", async () => {
    const full = await factories.createWorkLog(alice.id, { workDate: work.workDate, durationMinutes: 23 * 60 + 30 });
    const changeId = crypto.randomUUID();

    expect((await logWork(work, changeId, changeId)).ok).toBe(false);
    await updateWorkLog(full.id, { ...work, content: "Did some work", durationMinutes: 60 });

    expect((await logWork(work, changeId, changeId)).ok).toBe(true);
    expect(await findLog(full.id)).toMatchObject({ durationMinutes: 105 });
  });

  it("only takes days up to 14 days before or after today", async () => {
    expect((await logWork({ ...work, workDate: "2026-11-30" })).ok).toBe(true);
    expect((await logWork({ ...work, workDate: "2026-12-28" })).ok).toBe(true);
    for (const workDate of ["2026-11-29", "2026-12-29"]) {
      expect(await logWork({ ...work, workDate })).toEqual({
        ok: false,
        error: OUTSIDE_WINDOW,
        fieldErrors: { workDate: [OUTSIDE_WINDOW] },
      });
    }
    expect(await db.select().from(workLogs)).toHaveLength(2);
  });

  it("judges today by the user's own time zone", async () => {
    // 06:00 UTC on December 14 is still December 13 in Los Angeles.
    signInAs(await factories.createUser({ timezone: "America/Los_Angeles" }));

    expect((await logWork({ ...work, workDate: "2026-12-27" })).ok).toBe(true);
    expect((await logWork({ ...work, workDate: "2026-12-28" })).ok).toBe(false);
  });
});

describe("undoLogWork", () => {
  it("removes an entry that the undone log started", async () => {
    const logged = await logWork(work);
    if (!logged.ok) throw new Error("expected the entry to save");

    expect(await undoLogWork(logged.data.id, logged.data)).toEqual({ ok: true, data: null });
    expect(await findLog(logged.data.id)).toBeUndefined();
  });

  it("puts the entry back the way it was before the addition", async () => {
    const existing = await factories.createWorkLog(alice.id, { workDate: work.workDate, content: "Standup", durationMinutes: 15 });
    const logged = await logWork(work);
    if (!logged.ok) throw new Error("expected the addition to save");

    expect((await undoLogWork(logged.data.id, logged.data)).ok).toBe(true);
    expect(await findLog(existing.id)).toMatchObject({ content: "Standup", durationMinutes: 15 });
  });

  it("refuses once the entry has changed since", async () => {
    const logged = await logWork(work);
    if (!logged.ok) throw new Error("expected the entry to save");
    await updateWorkLog(logged.data.id, { ...work, content: "Rewritten" });

    expect(await undoLogWork(logged.data.id, logged.data)).toMatchObject({
      ok: false,
      error: "The entry has changed since, so this can't be undone. Edit it instead.",
    });
    expect(await findLog(logged.data.id)).toMatchObject({ content: "Rewritten" });
  });

  it("cannot touch another user's entry", async () => {
    const bobsLog = await factories.createWorkLog(bob.id, { content: "Bob's work" });
    const change = { previous: null, next: { content: "Bob's work", durationMinutes: bobsLog.durationMinutes } };

    expect(await undoLogWork(bobsLog.id, change)).toEqual({ ok: false, error: NOT_FOUND });
    expect(await findLog(bobsLog.id)).toBeDefined();
  });

  it("leaves entries more than 14 days old alone", async () => {
    const old = await factories.createWorkLog(alice.id, { workDate: "2026-11-20", content: "Old", durationMinutes: 60 });
    const change = { previous: null, next: { content: "Old", durationMinutes: 60 } };

    expect(await undoLogWork(old.id, change)).toEqual({ ok: false, error: READ_ONLY });
    expect(await findLog(old.id)).toBeDefined();
  });
});

describe("updateWorkLog", () => {
  it("saves the text and time, and moves the entry between project and general work", async () => {
    const project = await factories.createProject(alice.id);
    const log = await factories.createWorkLog(alice.id);

    expect(await updateWorkLog(log.id, { ...work, projectId: project.id, content: "**Renamed**" })).toEqual({
      ok: true,
      data: { id: log.id, merged: false },
    });
    expect(await findLog(log.id)).toMatchObject({
      category: "PROJECT",
      projectId: project.id,
      content: "**Renamed**",
      durationMinutes: 45,
      workDate: work.workDate,
    });

    expect((await updateWorkLog(log.id, { ...work, projectId: null })).ok).toBe(true);
    expect(await findLog(log.id)).toMatchObject({ category: "GENERAL", projectId: null });
  });

  it("merges into the entry already on the project and day it moves to", async () => {
    const earlier = await factories.createWorkLog(alice.id, { workDate: "2026-12-12", content: "Earlier", durationMinutes: 60 });
    const moved = await factories.createWorkLog(alice.id, { workDate: "2026-12-13", content: "Later", durationMinutes: 30 });

    expect(await updateWorkLog(moved.id, { ...work, content: "Later", durationMinutes: 30, workDate: "2026-12-12" })).toEqual({
      ok: true,
      data: { id: earlier.id, merged: true },
    });
    expect(await findLog(earlier.id)).toMatchObject({ content: "Earlier\n\nLater", durationMinutes: 90 });
    expect(await findLog(moved.id)).toBeUndefined();
  });

  it("refuses a merge that would go past 24 hours", async () => {
    const full = await factories.createWorkLog(alice.id, { workDate: "2026-12-12", durationMinutes: 23 * 60 + 20 });
    const moved = await factories.createWorkLog(alice.id, { workDate: "2026-12-13", durationMinutes: 60 });

    expect(await updateWorkLog(moved.id, { ...work, durationMinutes: 60, workDate: "2026-12-12" })).toMatchObject({
      ok: false,
      error: "That would put the entry over 24 hours.",
    });
    expect(await findLog(full.id)).toMatchObject({ durationMinutes: 23 * 60 + 20 });
    expect(await findLog(moved.id)).toBeDefined();
  });

  it("ignores an edit sent again after the entry has moved on", async () => {
    const log = await factories.createWorkLog(alice.id);
    const changeId = crypto.randomUUID();

    expect((await updateWorkLog(log.id, { ...work, content: "First edit" }, changeId)).ok).toBe(true);
    await updateWorkLog(log.id, { ...work, content: "Second edit" });

    expect(await updateWorkLog(log.id, { ...work, content: "First edit" }, changeId)).toEqual({
      ok: true,
      data: { id: log.id, merged: false },
    });
    expect(await findLog(log.id)).toMatchObject({ content: "Second edit" });
  });

  it("requires text", async () => {
    const log = await factories.createWorkLog(alice.id);

    expect(await updateWorkLog(log.id, { ...work, content: "   " })).toMatchObject({
      ok: false,
      error: "Describe what you worked on.",
    });
  });

  it("cannot edit another user's entry", async () => {
    const bobsLog = await factories.createWorkLog(bob.id, { content: "Bob's work" });

    expect(await updateWorkLog(bobsLog.id, { ...work, content: "Edited" })).toEqual({ ok: false, error: NOT_FOUND });
    expect(await findLog(bobsLog.id)).toMatchObject({ content: "Bob's work" });
  });

  it("can't change an entry more than 14 days old, or move one that far", async () => {
    const old = await factories.createWorkLog(alice.id, { workDate: "2026-11-20", content: "Old" });
    const recent = await factories.createWorkLog(alice.id, { workDate: "2026-12-10", content: "Recent" });

    expect(await updateWorkLog(old.id, { ...work, content: "Edited" })).toEqual({ ok: false, error: READ_ONLY });
    expect(await updateWorkLog(recent.id, { ...work, workDate: "2026-11-20" })).toMatchObject({
      ok: false,
      error: OUTSIDE_WINDOW,
    });
    expect(await findLog(old.id)).toMatchObject({ content: "Old", workDate: "2026-11-20" });
    expect(await findLog(recent.id)).toMatchObject({ content: "Recent", workDate: "2026-12-10" });
  });
});

describe("deleteWorkLog", () => {
  it("deletes the user's own entry", async () => {
    const log = await factories.createWorkLog(alice.id);

    expect(await deleteWorkLog(log.id)).toEqual({ ok: true, data: null });
    expect(await findLog(log.id)).toBeUndefined();
  });

  it("doesn't delete an entry brought back since, when the same delete is sent again", async () => {
    const log = await factories.createWorkLog(alice.id, { workDate: work.workDate });
    const changeId = crypto.randomUUID();

    expect((await deleteWorkLog(log.id, changeId)).ok).toBe(true);
    await logWork({ ...work, content: "Did some work", durationMinutes: 30 }, log.id);

    expect(await deleteWorkLog(log.id, changeId)).toEqual({ ok: true, data: null });
    expect(await findLog(log.id)).toBeDefined();
  });

  it("cannot delete another user's entry", async () => {
    const bobsLog = await factories.createWorkLog(bob.id);

    expect(await deleteWorkLog(bobsLog.id)).toEqual({ ok: false, error: NOT_FOUND });
    expect(await findLog(bobsLog.id)).toBeDefined();
  });

  it("can't delete an entry more than 14 days old", async () => {
    const old = await factories.createWorkLog(alice.id, { workDate: "2026-11-29" });

    expect(await deleteWorkLog(old.id)).toEqual({ ok: false, error: READ_ONLY });
    expect(await findLog(old.id)).toBeDefined();
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("getDayEntries", () => {
  it("lists the signed-in user's entries for that day with their projects", async () => {
    const project = await factories.createProject(alice.id, { name: "Client Portal" });
    await factories.createWorkLog(alice.id, { workDate: work.workDate, projectId: project.id, content: "Portal work" });
    await factories.createWorkLog(alice.id, { workDate: "2026-12-12", content: "Yesterday" });
    await factories.createWorkLog(bob.id, { workDate: work.workDate, content: "Bob's work" });

    const entries = await getDayEntries(work.workDate);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ content: "Portal work", project: { id: project.id, name: "Client Portal" } });
    expect(await getDayEntries("not-a-date")).toEqual([]);
  });
});
