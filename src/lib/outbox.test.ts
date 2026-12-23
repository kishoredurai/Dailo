import { describe, expect, it } from "vitest";
import {
  discard,
  type EntryState,
  entryState,
  keepMine,
  localVersion,
  parseOutbox,
  type PendingChange,
  restore,
  retryDraft,
  sendable,
  settle,
  toQueuedChange,
  withoutLocalEntry,
  withPending,
} from "@/lib/outbox";
import { SYNC_BATCH_MAX } from "@/lib/sync";
import type { DayLog } from "@/lib/work-logs";

const DAY = "2026-12-13";
const portal = { id: "00000000-0000-4000-8000-0000000000a1", name: "Client Portal", colorHex: "#8b5cf6" };

let sequence = 0;
const nextId = () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`;

function log(overrides: Partial<DayLog> = {}): DayLog {
  return { id: nextId(), content: "Standup", durationMinutes: 15, workDate: DAY, project: null, ...overrides };
}

const stateOf = (entry: DayLog): EntryState => entryState(entry);

function add(overrides: Partial<Extract<PendingChange, { kind: "add" }>> = {}): PendingChange {
  const id = nextId();
  return { id, kind: "add", entryId: id, status: "waiting", content: "Wrote tests", durationMinutes: 60, workDate: DAY, project: null, ...overrides };
}

function edit(entry: DayLog, next: Partial<EntryState>, overrides: Partial<PendingChange> = {}): PendingChange {
  return { id: nextId(), kind: "edit", entryId: entry.id, status: "waiting", base: stateOf(entry), next: { ...stateOf(entry), ...next }, ...overrides } as PendingChange;
}

function remove(entry: DayLog, overrides: Partial<PendingChange> = {}): PendingChange {
  return { id: nextId(), kind: "delete", entryId: entry.id, status: "waiting", base: stateOf(entry), ...overrides } as PendingChange;
}

describe("withPending", () => {
  it("shows waiting additions, starting the day's entry or adding to it", () => {
    const standup = log();
    const started = add({ project: portal, content: "Reviewed PR #42", durationMinutes: 30 });
    const shown = withPending([standup], [started, add({ content: "Pairing" }), add({ workDate: "2026-12-12" })], DAY);

    expect(shown).toEqual([
      { ...standup, content: "Standup\n\nPairing", durationMinutes: 75, sync: "waiting" },
      { id: started.entryId, content: "Reviewed PR #42", durationMinutes: 30, workDate: DAY, project: portal, sync: "waiting" },
    ]);
  });

  it("moves edited entries between days, merging into an entry that's already there, and drops deleted ones", () => {
    const standup = log();
    const gone = log({ project: portal });
    const review = log({ project: portal, content: "Review", workDate: "2026-12-12" });
    const notes = log({ content: "Notes", workDate: "2026-12-12" });
    const changes = [
      remove(gone),
      edit(notes, { workDate: DAY, content: "Notes, moved" }),
      edit(review, { workDate: DAY, content: "Review, moved" }),
    ];

    expect(withPending([standup, gone], changes, DAY)).toEqual([
      { ...standup, content: "Standup\n\nNotes, moved", durationMinutes: 30, sync: "waiting" },
      { ...review, workDate: DAY, content: "Review, moved", sync: "waiting" },
    ]);
    expect(withPending([review, notes], changes, "2026-12-12")).toEqual([]);
  });

  it("shows what's saved for entries whose changes didn't go through, and marks them", () => {
    const standup = log();
    const review = log({ project: portal });
    const changes = [
      edit(standup, { content: "Turned down" }, { status: "failed", error: "Nope" }),
      edit(standup, { content: "Made on top of it" }),
      edit(review, { content: "Clashed" }, { status: "conflict", current: { ...review, content: "Changed elsewhere" } }),
    ];

    expect(withPending([standup, review], changes, DAY)).toEqual([
      { ...standup, sync: "failed" },
      { ...review, sync: "conflict" },
    ]);
  });

  it("holds changes to an entry that an addition to it didn't make it into", () => {
    const standup = log();
    const addition = add({ into: standup.id, status: "failed", error: "That would put the entry over 24 hours." });
    const shown = withPending([standup], [addition, edit({ ...standup, content: "Standup\n\nWrote tests" }, { content: "Rewritten" })], DAY);

    expect(shown).toEqual([{ ...standup, sync: "failed" }]);
  });
});

describe("sendable", () => {
  it("sends waiting changes in order, holding back those made on top of one that didn't go through", () => {
    const standup = log();
    const review = log();
    const failed = edit(standup, { content: "Too long" }, { status: "failed", error: "Too long" });
    const held = remove(standup);
    const first = add();
    const second = edit(review, { content: "Edited" });

    expect(sendable([first, failed, held, second])).toEqual([first, second]);
  });

  it("splits a long queue over several requests", () => {
    const many = Array.from({ length: SYNC_BATCH_MAX + 5 }, () => add());
    expect(sendable(many)).toEqual(many.slice(0, SYNC_BATCH_MAX));

    const big = Array.from({ length: 20 }, () => add({ content: "x".repeat(19_000) }));
    const batch = sendable(big);
    expect(batch.length).toBeGreaterThan(0);
    expect(batch.length).toBeLessThan(20);
    expect(batch).toEqual(big.slice(0, batch.length));
  });
});

describe("settle", () => {
  it("drops saved changes and marks the ones that didn't go through", () => {
    const standup = log();
    const review = log();
    const saved = add({ sent: true });
    const failed = edit(standup, { content: "Over a day" }, { sent: true });
    const clashed = edit(review, { content: "Mine" }, { sent: true });
    const held = remove(standup, { sent: true });
    const unsent = add();

    expect(
      settle(
        [saved, failed, clashed, held, unsent],
        [
          { id: saved.id, status: "done", entryId: saved.entryId },
          { id: failed.id, status: "failed", error: "That would put the entry over 24 hours." },
          { id: clashed.id, status: "conflict", current: { ...review, content: "Theirs" } },
          { id: held.id, status: "held" },
        ],
      ),
    ).toEqual([
      { ...failed, status: "failed", error: "That would put the entry over 24 hours.", sent: false },
      { ...clashed, status: "conflict", current: { ...review, content: "Theirs" }, sent: false },
      held,
      unsent,
    ]);
  });

  it("points later changes at the entry an addition really went into", () => {
    const started = add();
    const shown = { id: started.entryId, ...stateOf(log({ content: "Wrote tests", durationMinutes: 60 })) };
    const later = edit(shown, { content: "Wrote more tests" });
    const more = add({ into: started.entryId });
    const left = settle([started, later, more], [{ id: started.id, status: "done", entryId: "elsewhere" }]);

    expect(left).toEqual([
      { ...later, entryId: "elsewhere" },
      { ...more, into: "elsewhere" },
    ]);
  });

  it("doesn't count a clash caused by an earlier change that was turned down", () => {
    const standup = log();
    const addition = add({ into: standup.id });
    const later = edit({ ...standup, content: "Standup\n\nWrote tests" }, { content: "Rewritten" });
    const left = settle(
      [addition, later],
      [
        { id: addition.id, status: "failed", error: "That would put the entry over 24 hours." },
        { id: later.id, status: "conflict", current: standup },
      ],
    );

    expect(left.map((change) => change.status)).toEqual(["failed", "waiting"]);
    expect(sendable(left)).toEqual([]);
  });
});

describe("discard", () => {
  it("drops a change with the later changes to its entry, and nothing else", () => {
    const standup = log();
    const other = add();
    const first = edit(standup, { content: "One" }, { status: "failed", error: "Nope" });
    const second = edit({ ...standup, content: "One" }, { content: "Two" });
    const into = add({ into: standup.id });

    expect(discard([other, first, second, into], first.id)).toEqual([other]);
    expect(discard([other, first, second, into], second.id)).toEqual([other, first]);
  });
});

describe("keepMine", () => {
  it("makes a clashing edit or delete again on top of what's saved now", () => {
    const standup = log();
    const theirs = { ...standup, content: "Theirs" };
    const mine = edit(standup, { content: "Mine" }, { status: "conflict", current: theirs, sent: false });
    const gone = remove(standup, { status: "conflict", current: theirs });

    expect(keepMine([mine], mine.id)).toEqual([
      { id: mine.id, kind: "edit", entryId: standup.id, status: "waiting", base: stateOf(theirs), next: { ...stateOf(standup), content: "Mine" } },
    ]);
    expect(keepMine([gone], gone.id)).toEqual([{ id: gone.id, kind: "delete", entryId: standup.id, status: "waiting", base: stateOf(theirs) }]);
  });

  it("brings back an entry deleted elsewhere as this device has it", () => {
    const standup = log();
    const mine = edit(standup, { content: "Mine" }, { status: "conflict", current: null });

    expect(keepMine([mine], mine.id)).toEqual([
      { id: mine.id, kind: "add", entryId: standup.id, status: "waiting", ...stateOf(standup), content: "Mine" },
    ]);
  });
});

describe("withoutLocalEntry", () => {
  it("forgets an entry that never left this device", () => {
    const other = add();
    const started = add();
    const changes = [other, started, edit({ id: started.entryId, ...stateOf(log()) }, { content: "Edited" })];

    expect(withoutLocalEntry(changes, started.entryId)).toEqual([other]);
  });

  it("won't when the server might have the entry", () => {
    const standup = log();
    const sent = add({ sent: true });

    expect(withoutLocalEntry([sent], sent.entryId)).toBeNull();
    expect(withoutLocalEntry([add({ into: standup.id })], standup.id)).toBeNull();
    expect(withoutLocalEntry([edit(standup, { content: "Edited" })], standup.id)).toBeNull();
    expect(withoutLocalEntry([], standup.id)).toBeNull();
  });
});

describe("restore", () => {
  it("takes back a delete that hasn't gone out, and otherwise adds the entry again under its id", () => {
    const standup = log();
    const deleted = remove(standup);

    expect(restore([deleted], standup, "restore-1")).toEqual([]);
    expect(restore([{ ...deleted, sent: true }], standup, "restore-1")).toEqual([
      { ...deleted, sent: true },
      { id: "restore-1", kind: "add", entryId: standup.id, status: "waiting", ...stateOf(standup) },
    ]);
  });
});

describe("retryDraft and localVersion", () => {
  it("offers an addition that was turned down as new work, with later edits to the entry it started", () => {
    const started = add({ status: "failed", error: "Pick a day no more than 14 days before or after today." });
    const shown = { id: started.entryId, ...stateOf(log({ content: "Wrote tests", durationMinutes: 60 })) };
    const changes = [started, edit(shown, { content: "Wrote more tests", durationMinutes: 90 })];

    expect(retryDraft(changes, started.id)).toEqual({
      kind: "add",
      state: { content: "Wrote more tests", durationMinutes: 90, workDate: DAY, project: null },
    });
  });

  it("offers just the added work when the addition went into an entry that was already there", () => {
    const standup = log();
    const addition = add({ into: standup.id, status: "failed", error: "Too long" });
    const changes = [addition, edit({ ...standup, content: "Standup\n\nWrote tests" }, { content: "Rewritten" })];

    expect(retryDraft(changes, addition.id)).toEqual({
      kind: "add",
      state: { content: "Wrote tests", durationMinutes: 60, workDate: DAY, project: null },
    });
  });

  it("offers an edit that was turned down on the entry as it was, and nothing once the entry is deleted", () => {
    const standup = log();
    const turnedDown = edit(standup, { content: "One", workDate: "2026-11-01" }, { status: "failed", error: "Too far back" });
    const later = edit({ ...standup, content: "One", workDate: "2026-11-01" }, { content: "Two" });

    expect(retryDraft([turnedDown, later], turnedDown.id)).toEqual({
      kind: "edit",
      entry: standup,
      state: { ...stateOf(standup), content: "Two", workDate: "2026-11-01" },
    });
    expect(retryDraft([turnedDown, remove(standup)], turnedDown.id)).toBeNull();
    expect(localVersion([turnedDown, later], turnedDown.id)).toEqual({ ...stateOf(standup), content: "Two", workDate: "2026-11-01" });
    expect(localVersion([remove(standup, { status: "conflict", current: standup })], "missing")).toBeNull();
  });
});

describe("toQueuedChange", () => {
  it("sends project ids, not what's kept for showing the change", () => {
    const standup = log({ project: portal });
    const change = edit(standup, { project: null }, { sent: true, status: "conflict", current: null });

    expect(toQueuedChange(change)).toEqual({
      id: change.id,
      kind: "edit",
      entryId: standup.id,
      base: { content: "Standup", durationMinutes: 15, workDate: DAY, projectId: portal.id },
      next: { content: "Standup", durationMinutes: 15, workDate: DAY, projectId: null },
    });
  });
});

describe("parseOutbox", () => {
  it("reads back what was stored, leaving out anything it can't read", () => {
    const change = add({ project: portal });

    expect(parseOutbox(JSON.stringify([change, { id: "x", kind: "rename" }, null]))).toEqual([change]);
    expect(parseOutbox("not json")).toEqual([]);
    expect(parseOutbox('{"id":"x"}')).toEqual([]);
    expect(parseOutbox(null)).toEqual([]);
  });
});
