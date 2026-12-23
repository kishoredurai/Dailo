import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { type WorkLog, workLogs } from "@/db/schema";
import type { CurrentUser } from "@/lib/session";
import type { EntryBase, QueuedChange } from "@/lib/sync";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";
import { POST } from "./route";

/** Monday, December 14 in Asia/Kolkata, the test users' time zone. */
const NOW = new Date("2026-12-14T06:00:00Z");
const SAME_SITE = { origin: "http://localhost:3000", "x-forwarded-host": "localhost:3000" };

let alice: CurrentUser;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  alice = await factories.createUser({ name: "Alice" });
  signInAs(alice);
});

afterEach(() => {
  vi.useRealTimers();
});

const sync = (body: unknown, headers: Record<string, string> = SAME_SITE) =>
  POST(
    new Request("http://localhost:3000/api/sync", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );

async function outcomesOf(changes: QueuedChange[]) {
  const response = await sync({ changes });
  expect(response.status).toBe(200);
  return ((await response.json()) as { outcomes: unknown[] }).outcomes;
}

async function findLog(id: string) {
  const [row] = await db.select().from(workLogs).where(eq(workLogs.id, id));
  return row;
}

const baseOf = (log: WorkLog): EntryBase => ({
  content: log.content,
  durationMinutes: log.durationMinutes,
  workDate: log.workDate,
  projectId: log.projectId,
});

type Addition = Extract<QueuedChange, { kind: "add" }>;

const addition = (overrides: Partial<Addition> = {}): Addition => {
  const id = crypto.randomUUID();
  return {
    id,
    kind: "add",
    entryId: id,
    content: "- Wrote the offline queue",
    durationMinutes: 60,
    workDate: "2026-12-13",
    projectId: null,
    ...overrides,
  };
};

describe("POST /api/sync", () => {
  it("needs a signed-in user from this site, and changes it can read", async () => {
    signInAs(null);
    expect((await sync({ changes: [addition()] })).status).toBe(401);

    signInAs(alice);
    expect((await sync({ changes: [addition()] }, { origin: "https://evil.example", "x-forwarded-host": "localhost:3000" })).status).toBe(403);
    expect((await sync({ changes: [] })).status).toBe(400);
    expect((await sync({ changes: [{ id: "1", kind: "add" }] })).status).toBe(400);
    expect(await db.select().from(workLogs)).toHaveLength(0);
  });

  it("applies additions, edits and deletes in the order they were made", async () => {
    const project = await factories.createProject(alice.id);
    const standup = await factories.createWorkLog(alice.id, { workDate: "2026-12-13", projectId: project.id, content: "Standup", durationMinutes: 15 });
    const old = await factories.createWorkLog(alice.id, { workDate: "2026-12-11", content: "Scrap this" });
    const started = addition();
    const edited = { content: "- Wrote the offline queue\n- Tested it", durationMinutes: 90, workDate: "2026-12-13", projectId: null };

    const outcomes = await outcomesOf([
      started,
      { id: crypto.randomUUID(), kind: "edit", entryId: started.entryId, base: { ...edited, content: started.content, durationMinutes: 60 }, next: edited },
      addition({ projectId: project.id, content: "Reviewed PR #42", durationMinutes: 30 }),
      { id: crypto.randomUUID(), kind: "delete", entryId: old.id, base: baseOf(old) },
    ]);

    expect(outcomes).toEqual([
      { id: started.id, status: "done", entryId: started.entryId },
      expect.objectContaining({ status: "done", entryId: started.entryId }),
      expect.objectContaining({ status: "done", entryId: standup.id }),
      expect.objectContaining({ status: "done", entryId: null }),
    ]);
    expect(await findLog(started.entryId)).toMatchObject({ content: edited.content, durationMinutes: 90 });
    expect(await findLog(standup.id)).toMatchObject({ content: "Standup\n\nReviewed PR #42", durationMinutes: 45 });
    expect(await findLog(old.id)).toBeUndefined();
  });

  it("changes nothing when the same changes are sent again", async () => {
    const standup = await factories.createWorkLog(alice.id, { workDate: "2026-12-13", content: "Standup", durationMinutes: 15 });
    const changes: QueuedChange[] = [
      addition({ content: "Pairing", durationMinutes: 30 }),
      { id: crypto.randomUUID(), kind: "edit", entryId: standup.id, base: { ...baseOf(standup), content: "Standup\n\nPairing", durationMinutes: 45 }, next: { ...baseOf(standup), content: "Standup and pairing", durationMinutes: 45 } },
    ];

    await outcomesOf(changes);
    const again = await outcomesOf(changes);

    expect(again).toEqual(changes.map((change) => expect.objectContaining({ id: change.id, status: "done" })));
    expect(await db.select().from(workLogs)).toHaveLength(1);
    expect(await findLog(standup.id)).toMatchObject({ content: "Standup and pairing", durationMinutes: 45 });
  });

  it("won't overwrite an entry changed elsewhere, and says what it holds now", async () => {
    const project = await factories.createProject(alice.id, { name: "Client Portal", colorHex: "#14b8a6" });
    const log = await factories.createWorkLog(alice.id, { workDate: "2026-12-13", projectId: project.id, content: "Before" });
    const seenOffline = baseOf(log);
    await db.update(workLogs).set({ content: "Changed on the laptop", durationMinutes: 120 }).where(eq(workLogs.id, log.id));

    const outcomes = await outcomesOf([
      { id: crypto.randomUUID(), kind: "edit", entryId: log.id, base: seenOffline, next: { ...seenOffline, content: "Changed on the phone" } },
    ]);

    expect(outcomes).toEqual([
      expect.objectContaining({
        status: "conflict",
        current: {
          id: log.id,
          content: "Changed on the laptop",
          durationMinutes: 120,
          workDate: "2026-12-13",
          project: { id: project.id, name: "Client Portal", colorHex: "#14b8a6", isArchived: false },
        },
      }),
    ]);
    expect(await findLog(log.id)).toMatchObject({ content: "Changed on the laptop" });
  });

  it("reports an edit to an entry deleted elsewhere, and a delete of one changed elsewhere", async () => {
    const gone = await factories.createWorkLog(alice.id, { workDate: "2026-12-12", content: "Deleted on the laptop" });
    const changed = await factories.createWorkLog(alice.id, { workDate: "2026-12-13", content: "Before" });
    const alreadyDeleted = await factories.createWorkLog(alice.id, { workDate: "2026-12-11", content: "Deleted on both" });
    const bases = { gone: baseOf(gone), changed: baseOf(changed), alreadyDeleted: baseOf(alreadyDeleted) };
    await db.delete(workLogs).where(eq(workLogs.id, gone.id));
    await db.delete(workLogs).where(eq(workLogs.id, alreadyDeleted.id));
    await db.update(workLogs).set({ content: "Added to on the laptop" }).where(eq(workLogs.id, changed.id));

    const outcomes = await outcomesOf([
      { id: crypto.randomUUID(), kind: "edit", entryId: gone.id, base: bases.gone, next: { ...bases.gone, content: "Edited on the phone" } },
      { id: crypto.randomUUID(), kind: "delete", entryId: changed.id, base: bases.changed },
      { id: crypto.randomUUID(), kind: "delete", entryId: alreadyDeleted.id, base: bases.alreadyDeleted },
    ]);

    expect(outcomes).toEqual([
      expect.objectContaining({ status: "conflict", current: null }),
      expect.objectContaining({ status: "conflict", current: expect.objectContaining({ content: "Added to on the laptop" }) }),
      expect.objectContaining({ status: "done" }),
    ]);
    expect(await findLog(gone.id)).toBeUndefined();
    expect(await findLog(changed.id)).toBeDefined();
  });

  it("holds back later changes to an entry whose earlier change didn't go through", async () => {
    const tooFar = addition({ workDate: "2026-11-20" });
    const fine = addition({ workDate: "2026-12-12" });

    const outcomes = await outcomesOf([
      tooFar,
      { id: crypto.randomUUID(), kind: "delete", entryId: tooFar.entryId, base: { content: tooFar.content, durationMinutes: 60, workDate: "2026-11-20", projectId: null } },
      fine,
      { id: crypto.randomUUID(), kind: "edit", entryId: fine.entryId, base: { content: fine.content, durationMinutes: 60, workDate: "2026-12-12", projectId: null }, next: { content: "", durationMinutes: 60, workDate: "2026-12-12", projectId: null } },
    ]);

    expect(outcomes).toEqual([
      expect.objectContaining({ status: "failed", error: "Pick a day no more than 14 days before or after today." }),
      expect.objectContaining({ status: "held" }),
      expect.objectContaining({ status: "done" }),
      expect.objectContaining({ status: "failed", error: "Describe what you worked on." }),
    ]);
    expect(await db.select().from(workLogs)).toHaveLength(1);
  });

  it("checks a later edit against the entry an addition really went into", async () => {
    const laptop = await factories.createWorkLog(alice.id, { workDate: "2026-12-13", content: "From the laptop", durationMinutes: 30 });
    const started = addition();

    const outcomes = await outcomesOf([
      started,
      { id: crypto.randomUUID(), kind: "edit", entryId: started.entryId, base: { content: started.content, durationMinutes: 60, workDate: "2026-12-13", projectId: null }, next: { content: "Rewritten on the phone", durationMinutes: 60, workDate: "2026-12-13", projectId: null } },
    ]);

    expect(outcomes).toEqual([
      expect.objectContaining({ status: "done", entryId: laptop.id }),
      expect.objectContaining({ status: "conflict", current: expect.objectContaining({ id: laptop.id, content: "From the laptop\n\n- Wrote the offline queue" }) }),
    ]);
    expect(await findLog(laptop.id)).toMatchObject({ content: "From the laptop\n\n- Wrote the offline queue", durationMinutes: 90 });
  });

  it("only touches the signed-in user's entries", async () => {
    const bob = await factories.createUser({ name: "Bob" });
    const bobs = await factories.createWorkLog(bob.id, { workDate: "2026-12-13", content: "Bob's work" });

    const outcomes = await outcomesOf([
      { id: crypto.randomUUID(), kind: "edit", entryId: bobs.id, base: baseOf(bobs), next: { ...baseOf(bobs), content: "Mine now" } },
      { id: crypto.randomUUID(), kind: "delete", entryId: bobs.id, base: baseOf(bobs) },
    ]);

    expect(outcomes).toEqual([expect.objectContaining({ status: "conflict", current: null }), expect.objectContaining({ status: "held" })]);
    expect(await findLog(bobs.id)).toMatchObject({ userId: bob.id, content: "Bob's work" });
  });
});
