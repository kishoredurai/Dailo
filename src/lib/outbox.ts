import { z } from "zod";
import { appendContent } from "@/lib/entry-content";
import { type ChangeOutcome, type EntryBase, type QueuedChange, SYNC_BATCH_MAX } from "@/lib/sync";
import type { DayLog } from "@/lib/work-logs";

const projectSchema = z
  .object({ id: z.string(), name: z.string(), colorHex: z.string(), isArchived: z.boolean().optional() })
  .nullable();
const stateSchema = z.object({ content: z.string(), durationMinutes: z.number(), workDate: z.string(), project: projectSchema });
const tracking = {
  id: z.string(),
  entryId: z.string(),
  status: z.enum(["waiting", "failed", "conflict"]),
  error: z.string().optional(),
  current: stateSchema.extend({ id: z.string() }).nullable().optional(),
  sent: z.boolean().optional(),
};
const pendingChangeSchema = z.discriminatedUnion("kind", [
  stateSchema.extend({ ...tracking, kind: z.literal("add"), into: z.string().optional() }),
  z.object({ ...tracking, kind: z.literal("edit"), base: stateSchema, next: stateSchema }),
  z.object({ ...tracking, kind: z.literal("delete"), base: stateSchema }),
]);

/** An entry apart from its id: what a change was made on, or what it leaves behind. */
export type EntryState = z.infer<typeof stateSchema>;

/**
 * A change kept on this device until the server has it; they're sent in the order they
 * were made. An addition shown going into an entry that was already there names it in
 * `into`. "failed" means the server turned the change down, and "conflict" that its entry
 * was changed elsewhere first, with `current` holding what's saved now. `sent` means the
 * change may already have reached the server.
 */
export type PendingChange = z.infer<typeof pendingChangeSchema>;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewChange = DistributiveOmit<PendingChange, "status" | "error" | "current">;

/** Where a user's queue is kept on this device. */
export const outboxKey = (userId: string) => `dailo:outbox:v1:${userId}`;

/** Roughly the most one sync request carries, well under the body size limits of common proxies. */
const BATCH_CHARS = 300_000;

export const entryState = ({ content, durationMinutes, workDate, project }: EntryState): EntryState => ({
  content,
  durationMinutes,
  workDate,
  project,
});

const baseOf = (state: EntryState): EntryBase => ({
  content: state.content,
  durationMinutes: state.durationMinutes,
  workDate: state.workDate,
  projectId: state.project?.id ?? null,
});

/** The change as the sync endpoint takes it. */
export function toQueuedChange(change: PendingChange): QueuedChange {
  const { id, entryId } = change;
  if (change.kind === "add") return { id, kind: "add", entryId, ...baseOf(change) };
  if (change.kind === "edit") return { id, kind: "edit", entryId, base: baseOf(change.base), next: baseOf(change.next) };
  return { id, kind: "delete", entryId, base: baseOf(change.base) };
}

/** The entry a change is about. An addition shown going into an entry goes with that entry's changes. */
export const entryOf = (change: PendingChange) => (change.kind === "add" ? (change.into ?? change.entryId) : change.entryId);

/** Ids of waiting changes made on top of one that didn't go through; they wait until it's sorted out. */
export function heldChanges(changes: readonly PendingChange[]): Set<string> {
  const stuck = new Set<string>();
  const held = new Set<string>();
  for (const change of changes) {
    if (change.status !== "waiting") stuck.add(entryOf(change));
    else if (stuck.has(entryOf(change))) held.add(change.id);
  }
  return held;
}

/** The changes to send next, in order: waiting ones that aren't held, as many as one request takes. */
export function sendable(changes: readonly PendingChange[]): PendingChange[] {
  const held = heldChanges(changes);
  const batch: PendingChange[] = [];
  let chars = 0;
  for (const change of changes) {
    if (change.status !== "waiting" || held.has(change.id)) continue;
    chars += JSON.stringify(toQueuedChange(change)).length;
    if (batch.length === SYNC_BATCH_MAX || (batch.length > 0 && chars > BATCH_CHARS)) break;
    batch.push(change);
  }
  return batch;
}

export type SyncMark = "waiting" | "failed" | "conflict";

/** A day's entry as it's shown, marked when this device has changes to it the server doesn't have yet. */
export type SyncedLog = DayLog & { sync?: SyncMark };

const inSlot = (entry: EntryState, workDate: string, projectId: string | null) =>
  entry.workDate === workDate && (entry.project?.id ?? null) === projectId;

/**
 * A day's entries as they'll be once the waiting changes are saved, worked out the way the
 * server does it: an addition goes into the day's entry for its project, and an entry moved
 * onto one that's already there is merged into it. Changes that didn't go through aren't
 * shown, but their entries are marked.
 */
export function withPending(entries: readonly DayLog[], changes: readonly PendingChange[], date: string): SyncedLog[] {
  const held = heldChanges(changes);
  let shown: SyncedLog[] = [...entries];

  function place(entry: DayLog) {
    const occupant = shown.find((other) => inSlot(other, date, entry.project?.id ?? null));
    if (!occupant) {
      shown.push({ ...entry, sync: "waiting" });
      return;
    }
    const merged: SyncedLog = {
      ...occupant,
      content: appendContent(occupant.content, entry.content),
      durationMinutes: occupant.durationMinutes + entry.durationMinutes,
      sync: "waiting",
    };
    shown = shown.map((other) => (other === occupant ? merged : other));
  }

  for (const change of changes) {
    if (change.status !== "waiting" || held.has(change.id)) continue;
    if (change.kind !== "add") shown = shown.filter((entry) => entry.id !== change.entryId);
    if (change.kind === "add" && change.workDate === date) place({ id: change.entryId, ...entryState(change) });
    if (change.kind === "edit" && change.next.workDate === date) place({ id: change.entryId, ...change.next });
  }

  const marks = new Map<string, SyncMark>();
  for (const change of changes) {
    if (change.status === "waiting" || marks.get(entryOf(change)) === "conflict") continue;
    marks.set(entryOf(change), change.status);
  }
  return shown.map((entry) => {
    const mark = marks.get(entry.id);
    return mark ? { ...entry, sync: mark } : entry;
  });
}

function followMoves(change: PendingChange, movedTo: ReadonlyMap<string, string>): PendingChange {
  if (change.kind === "add") {
    const into = change.into && movedTo.get(change.into);
    return into ? { ...change, into } : change;
  }
  const entryId = movedTo.get(change.entryId);
  return entryId ? { ...change, entryId } : change;
}

/**
 * The queue once the server has answered for some of it: saved changes leave, and later
 * changes follow an entry to where the server put it. A clash on top of a change that was
 * turned down isn't a real one, so that change just waits.
 */
export function settle(changes: readonly PendingChange[], outcomes: readonly ChangeOutcome[]): PendingChange[] {
  const answers = new Map(outcomes.map((outcome) => [outcome.id, outcome]));
  const movedTo = new Map<string, string>();
  const stuck = new Set<string>();
  const left: PendingChange[] = [];

  for (const original of changes) {
    const change = followMoves(original, movedTo);
    const entry = entryOf(change);
    const answer = answers.get(change.id);
    if (answer?.status === "done") {
      if (answer.entryId && answer.entryId !== change.entryId) movedTo.set(change.entryId, answer.entryId);
      continue;
    }

    let next = change;
    if (answer?.status === "failed") next = { ...change, status: "failed", error: answer.error, sent: false };
    else if (answer?.status === "conflict" && stuck.has(entry)) next = { ...change, sent: false };
    else if (answer?.status === "conflict") next = { ...change, status: "conflict", current: answer.current, sent: false };
    if (next.status !== "waiting") stuck.add(entry);
    left.push(next);
  }
  return left;
}

/** A change, then the later changes to the same entry, which were made on top of it. */
export function followers(changes: readonly PendingChange[], id: string): PendingChange[] {
  const index = changes.findIndex((change) => change.id === id);
  if (index === -1) return [];
  const entry = entryOf(changes[index]);
  return changes.filter((change, at) => at === index || (at > index && entryOf(change) === entry));
}

/** Without a change and the later changes to its entry that were made on top of it. */
export function discard(changes: readonly PendingChange[], id: string): PendingChange[] {
  const dropped = new Set(followers(changes, id).map((change) => change.id));
  return changes.filter((change) => !dropped.has(change.id));
}

/**
 * Settles a clash in favour of this device: the change is made again on top of what's saved
 * now. An entry that was deleted elsewhere comes back as this device has it.
 */
export function keepMine(changes: readonly PendingChange[], id: string): PendingChange[] {
  return changes.flatMap((change): PendingChange[] => {
    if (change.id !== id || change.status !== "conflict") return [change];
    const { current } = change;
    const tracking = { id: change.id, entryId: change.entryId, status: "waiting" as const };
    if (change.kind === "edit" && current) return [{ ...tracking, kind: "edit", base: entryState(current), next: change.next }];
    if (change.kind === "edit") return [{ ...tracking, kind: "add", ...change.next }];
    if (change.kind === "delete" && current) return [{ ...tracking, kind: "delete", base: entryState(current) }];
    return [];
  });
}

/**
 * Without the changes behind an entry that so far only exists on this device, or null if
 * the server might have it: it was there before, or one of its changes may have been sent.
 */
export function withoutLocalEntry(changes: readonly PendingChange[], entryId: string): PendingChange[] | null {
  const own = changes.filter((change) => entryOf(change) === entryId);
  const [first] = own;
  if (!first || first.kind !== "add" || first.into || own.some((change) => change.sent)) return null;
  return changes.filter((change) => entryOf(change) !== entryId);
}

/** Brings back a deleted entry: takes back its delete if that hasn't gone out, or adds it again under its id. */
export function restore(changes: readonly PendingChange[], entry: DayLog, id: string): PendingChange[] {
  const last = changes.findLast((change) => entryOf(change) === entry.id);
  if (last?.kind === "delete" && last.status === "waiting" && !last.sent) return changes.filter((change) => change !== last);
  return [...changes, { id, kind: "add", entryId: entry.id, status: "waiting", ...entryState(entry) }];
}

/** What an entry holds after a run of changes, starting from `start`; null once it's deleted. */
function replay(start: EntryState | null, changes: readonly PendingChange[]): EntryState | null {
  return changes.reduce<EntryState | null>((state, change) => {
    if (change.kind === "delete") return null;
    if (change.kind === "edit") return change.next;
    if (!state) return entryState(change);
    return {
      ...state,
      content: appendContent(state.content, change.content),
      durationMinutes: state.durationMinutes + change.durationMinutes,
    };
  }, start);
}

/** This device's version of the entry a change is about, with the later changes to it; null if it ends deleted. */
export function localVersion(changes: readonly PendingChange[], id: string): EntryState | null {
  const chain = followers(changes, id);
  const [first] = chain;
  if (!first) return null;
  return replay(first.kind === "add" ? null : first.base, chain);
}

/** New work to log again, or an entry to edit again, with what this device had for it. */
export type RetryDraft = { kind: "add"; state: EntryState } | { kind: "edit"; entry: DayLog; state: EntryState };

/** What to open in the composer to fix a change the server turned down; null if this device deleted the entry anyway. */
export function retryDraft(changes: readonly PendingChange[], id: string): RetryDraft | null {
  const chain = followers(changes, id);
  const [first] = chain;
  if (!first) return null;
  if (first.kind === "add") {
    const final = replay(null, chain);
    // Later edits to an entry the addition went into hold that whole entry, not just the added work.
    const state = final && first.into ? entryState(first) : final;
    return state && { kind: "add", state };
  }
  const state = replay(first.base, chain);
  return state && { kind: "edit", entry: { id: first.entryId, ...first.base }, state };
}

/** A user's queue as stored on this device; anything that can't be read is left out. */
export function parseOutbox(json: string | null): PendingChange[] {
  if (!json) return [];
  try {
    const value: unknown = JSON.parse(json);
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) => {
      const parsed = pendingChangeSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });
  } catch {
    return [];
  }
}
