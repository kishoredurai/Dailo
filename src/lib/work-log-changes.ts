import "server-only";
import { and, eq, isNull, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { appliedChanges, projects, workLogs } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { todayKey } from "@/lib/dates";
import { MAX_DURATION_MINUTES } from "@/lib/duration";
import { appendContent, ENTRY_CONTENT_MAX } from "@/lib/entry-content";
import { findDayLog } from "@/lib/queries/work-logs";
import type { CurrentUser } from "@/lib/session";
import type { ChangeOutcome, EntryBase, QueuedChange } from "@/lib/sync";
import {
  type DayLog,
  type EntryAddition,
  entryAdditionSchema,
  type EntryInput,
  entryInputSchema,
  isEditableDate,
  OUTSIDE_EDIT_WINDOW,
  READ_ONLY_ENTRIES,
} from "@/lib/work-logs";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const idSchema = z.uuid();
const NOT_FOUND = "That entry no longer exists.";
const INVALID = "Please check the entry and try again.";
const TOO_LONG = "That would make the entry too long. Edit it to make room first.";
const OVER_A_DAY = "That would put the entry over 24 hours.";
const UNAVAILABLE_PROJECT = "That project isn't available.";
const CHANGED_ELSEWHERE = "This entry was changed somewhere else in the meantime.";

/** What an entry held at one point, so a change to it can be undone. */
export type EntrySnapshot = { content: string; durationMinutes: number };

/** The entry was changed or deleted elsewhere after the browser last saw it; `current` is what's saved now. */
export type Conflict = { ok: false; error: string; conflict: { current: DayLog | null } };

const snapshotSchema = z.object({
  content: z.string().max(ENTRY_CONTENT_MAX),
  durationMinutes: z.number().int().min(0).max(MAX_DURATION_MINUTES),
});
const loggedChangeSchema = z.object({ previous: snapshotSchema.nullable(), next: snapshotSchema });

/** Stands in for a conflict inside a transaction, which is looked up once the transaction is over. */
const CHANGED = Symbol("changed");

function invalid(error: z.ZodError) {
  return fail(error.issues[0]?.message ?? INVALID, z.flattenError(error).fieldErrors);
}

const outsideWindow = () => fail(OUTSIDE_EDIT_WINDOW, { workDate: [OUTSIDE_EDIT_WINDOW] });

/** Whether entries on `workDate` can still be changed, judged by the day it is where the user lives. */
const canChange = (user: CurrentUser, workDate: string) => isEditableDate(workDate, todayKey(user.timezone));

const categoryFor = (projectId: string | null) => (projectId ? ("PROJECT" as const) : ("GENERAL" as const));

/** Projects are only assignable by their owner; archived ones stay valid for older entries. */
async function ownsProject(userId: string, projectId: string | null) {
  if (!projectId) return true;
  const [row] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  return Boolean(row);
}

/** The one entry a user can have for a project (or for general work) on a day. */
function inSlot(userId: string, workDate: string, projectId: string | null) {
  return and(
    eq(workLogs.userId, userId),
    eq(workLogs.workDate, workDate),
    projectId ? eq(workLogs.projectId, projectId) : isNull(workLogs.projectId),
  );
}

const sameAs = (entry: EntryBase, base: EntryBase) =>
  entry.content === base.content &&
  entry.durationMinutes === base.durationMinutes &&
  entry.workDate === base.workDate &&
  entry.projectId === base.projectId;

async function conflict(userId: string, id: string): Promise<Conflict> {
  return { ok: false, error: CHANGED_ELSEWHERE, conflict: { current: await findDayLog(userId, id) } };
}

async function wasApplied(userId: string, changeId: string) {
  const [row] = await db
    .select({ id: appliedChanges.id })
    .from(appliedChanges)
    .where(and(eq(appliedChanges.id, changeId), eq(appliedChanges.userId, userId)));
  return Boolean(row);
}

/**
 * Remembers a change the browser sent under its own id, in the transaction that applies
 * it. If the same change was applied meanwhile, this throws a unique violation and the
 * whole transaction rolls back.
 */
async function remember(tx: Transaction, userId: string, changeId: string | undefined) {
  if (!changeId) return;
  await tx.insert(appliedChanges).values({ id: changeId, userId });
  await tx
    .delete(appliedChanges)
    .where(and(eq(appliedChanges.userId, userId), lt(appliedChanges.createdAt, sql`now() - interval '30 days'`)));
}

/** What an addition that already went through left behind: the day's entry it went into. */
async function alreadyAdded(userId: string, workDate: string, projectId: string | null, fallbackId: string) {
  const [entry] = await db
    .select({ id: workLogs.id, content: workLogs.content, durationMinutes: workLogs.durationMinutes })
    .from(workLogs)
    .where(inSlot(userId, workDate, projectId));
  return ok({
    id: entry?.id ?? fallbackId,
    previous: null,
    next: { content: entry?.content ?? "", durationMinutes: entry?.durationMinutes ?? 0 },
  });
}

/**
 * Adds to the day's entry for a project, starting it if there isn't one yet. A new entry
 * takes `entryId`, so the browser can show it before the server answers, and adding again
 * under that id changes nothing. Sending the same addition again under its `changeId`
 * changes nothing either, even when it went into an entry that was already there.
 */
export async function addWork(
  user: CurrentUser,
  input: EntryAddition,
  { entryId, changeId }: { entryId?: string; changeId?: string } = {},
): Promise<ActionResult<{ id: string; previous: EntrySnapshot | null; next: EntrySnapshot }>> {
  if (entryId !== undefined && !idSchema.safeParse(entryId).success) return fail(INVALID);
  if (changeId !== undefined && !idSchema.safeParse(changeId).success) return fail(INVALID);
  const parsed = entryAdditionSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { content, projectId, durationMinutes, workDate } = parsed.data;
  const applied = () => alreadyAdded(user.id, workDate, projectId, entryId ?? changeId!);

  // Checked first: an addition that went through still counts once its day has become read-only.
  if (changeId && (await wasApplied(user.id, changeId))) return applied();
  if (!canChange(user, workDate)) return outsideWindow();
  if (!(await ownsProject(user.id, projectId))) return fail(UNAVAILABLE_PROJECT);

  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: workLogs.id, content: workLogs.content, durationMinutes: workLogs.durationMinutes })
          .from(workLogs)
          .where(inSlot(user.id, workDate, projectId))
          .for("update");

        if (!existing) {
          if (!content) return fail("Describe what you worked on.", { content: ["Describe what you worked on."] });
          const [row] = await tx
            .insert(workLogs)
            .values({ id: entryId, userId: user.id, projectId, category: categoryFor(projectId), content, durationMinutes, workDate })
            .returning({ id: workLogs.id });
          await remember(tx, user.id, changeId);
          return ok({ id: row.id, previous: null, next: { content, durationMinutes } });
        }

        const current = { content: existing.content, durationMinutes: existing.durationMinutes };
        if (existing.id === entryId) return ok({ id: existing.id, previous: null, next: current });
        if (!content && durationMinutes === 0) return fail("Write something or add time first.");

        const next = {
          content: appendContent(existing.content, content),
          durationMinutes: existing.durationMinutes + durationMinutes,
        };
        if (next.content.length > ENTRY_CONTENT_MAX) return fail(TOO_LONG);
        if (next.durationMinutes > MAX_DURATION_MINUTES) return fail(OVER_A_DAY);
        await tx.update(workLogs).set(next).where(eq(workLogs.id, existing.id));
        await remember(tx, user.id, changeId);
        return ok({ id: existing.id, previous: current, next });
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // The same addition went through meanwhile, or another save started the day's entry first and the retry adds to it.
      if (changeId && (await wasApplied(user.id, changeId))) return applied();
      if (attempt >= 2) return fail(INVALID);
    }
  }
}

/** Reverts what `addWork` did, as long as nothing has changed the entry since. */
export async function undoAddition(
  user: CurrentUser,
  id: string,
  change: { previous: EntrySnapshot | null; next: EntrySnapshot },
): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);
  const parsed = loggedChangeSchema.safeParse(change);
  if (!parsed.success) return fail(INVALID);
  const { previous, next } = parsed.data;

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ content: workLogs.content, durationMinutes: workLogs.durationMinutes, workDate: workLogs.workDate })
      .from(workLogs)
      .where(and(eq(workLogs.id, id), eq(workLogs.userId, user.id)))
      .for("update");
    if (!row) return fail(NOT_FOUND);
    if (!canChange(user, row.workDate)) return fail(READ_ONLY_ENTRIES);
    if (row.content !== next.content || row.durationMinutes !== next.durationMinutes) {
      return fail("The entry has changed since, so this can't be undone. Edit it instead.");
    }
    if (previous) await tx.update(workLogs).set(previous).where(eq(workLogs.id, id));
    else await tx.delete(workLogs).where(eq(workLogs.id, id));
    return ok();
  });
}

/**
 * Saves an edited entry. Moving it to a project and day that already have an entry
 * merges it into that one, which keeps its id. Given the `base` the edit was made on,
 * it won't overwrite an entry that has changed since, and says what it holds now.
 */
export async function editWork(
  user: CurrentUser,
  id: string,
  input: EntryInput,
  { changeId, base }: { changeId?: string; base?: EntryBase } = {},
): Promise<ActionResult<{ id: string; merged: boolean }> | Conflict> {
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);
  if (changeId !== undefined && !idSchema.safeParse(changeId).success) return fail(INVALID);
  const parsed = entryInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const data = parsed.data;
  if (changeId && (await wasApplied(user.id, changeId))) return ok({ id, merged: false });
  if (!canChange(user, data.workDate)) return outsideWindow();
  if (!(await ownsProject(user.id, data.projectId))) return fail(UNAVAILABLE_PROJECT);

  try {
    const result = await db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          content: workLogs.content,
          durationMinutes: workLogs.durationMinutes,
          workDate: workLogs.workDate,
          projectId: workLogs.projectId,
        })
        .from(workLogs)
        .where(and(eq(workLogs.id, id), eq(workLogs.userId, user.id)))
        .for("update");
      if (!current) return base ? CHANGED : fail(NOT_FOUND);
      if (!canChange(user, current.workDate)) return fail(READ_ONLY_ENTRIES);
      if (base && !sameAs(current, base)) return CHANGED;

      const [occupant] = await tx
        .select({ id: workLogs.id, content: workLogs.content, durationMinutes: workLogs.durationMinutes })
        .from(workLogs)
        .where(and(inSlot(user.id, data.workDate, data.projectId), ne(workLogs.id, id)))
        .for("update");
      if (!occupant) {
        await tx
          .update(workLogs)
          .set({ ...data, category: categoryFor(data.projectId) })
          .where(eq(workLogs.id, id));
        await remember(tx, user.id, changeId);
        return ok({ id, merged: false });
      }

      const merged = {
        content: appendContent(occupant.content, data.content),
        durationMinutes: occupant.durationMinutes + data.durationMinutes,
      };
      if (merged.content.length > ENTRY_CONTENT_MAX) return fail(TOO_LONG);
      if (merged.durationMinutes > MAX_DURATION_MINUTES) return fail(OVER_A_DAY);
      await tx.delete(workLogs).where(eq(workLogs.id, id));
      await tx.update(workLogs).set(merged).where(eq(workLogs.id, occupant.id));
      await remember(tx, user.id, changeId);
      return ok({ id: occupant.id, merged: true });
    });
    return result === CHANGED ? conflict(user.id, id) : result;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    if (changeId && (await wasApplied(user.id, changeId))) return ok({ id, merged: false });
    return fail("Another entry was just saved for that project and day. Try again.");
  }
}

/**
 * Deletes an entry. Given the `base` it was deleted from, it leaves alone an entry that
 * has changed since, and counts one that's already gone as deleted.
 */
export async function deleteWork(
  user: CurrentUser,
  id: string,
  { changeId, base }: { changeId?: string; base?: EntryBase } = {},
): Promise<ActionResult | Conflict> {
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);
  if (changeId !== undefined && !idSchema.safeParse(changeId).success) return fail(INVALID);
  if (changeId && (await wasApplied(user.id, changeId))) return ok();

  try {
    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          content: workLogs.content,
          durationMinutes: workLogs.durationMinutes,
          workDate: workLogs.workDate,
          projectId: workLogs.projectId,
        })
        .from(workLogs)
        .where(and(eq(workLogs.id, id), eq(workLogs.userId, user.id)))
        .for("update");
      if (!row) return base ? ok() : fail(NOT_FOUND);
      if (!canChange(user, row.workDate)) return fail(READ_ONLY_ENTRIES);
      if (base && !sameAs(row, base)) return CHANGED;
      await tx.delete(workLogs).where(eq(workLogs.id, id));
      await remember(tx, user.id, changeId);
      return ok();
    });
    return result === CHANGED ? conflict(user.id, id) : result;
  } catch (error) {
    if (isUniqueViolation(error) && changeId && (await wasApplied(user.id, changeId))) return ok();
    throw error;
  }
}

async function applyQueuedChange(user: CurrentUser, change: QueuedChange, entryId: string): Promise<ChangeOutcome> {
  const { id } = change;
  const result =
    change.kind === "add"
      ? await addWork(
          user,
          { content: change.content, durationMinutes: change.durationMinutes, workDate: change.workDate, projectId: change.projectId },
          { entryId, changeId: id },
        )
      : change.kind === "edit"
        ? await editWork(user, entryId, change.next, { changeId: id, base: change.base })
        : await deleteWork(user, entryId, { changeId: id, base: change.base });

  if (result.ok) return { id, status: "done", entryId: result.data?.id ?? null };
  if ("conflict" in result) return { id, status: "conflict", current: result.conflict.current };
  return { id, status: "failed", error: result.error };
}

/**
 * Applies changes a browser made while it was offline, in the order it made them. A
 * change that doesn't go through holds back the later changes to its entry, which were
 * made on top of it.
 */
export async function applyQueuedChanges(user: CurrentUser, changes: readonly QueuedChange[]): Promise<ChangeOutcome[]> {
  // An addition the browser expected to start an entry can go into one that was saved elsewhere meanwhile.
  const landedIn = new Map<string, string>();
  const stuck = new Set<string>();
  const outcomes: ChangeOutcome[] = [];

  for (const change of changes) {
    if (stuck.has(change.entryId)) {
      outcomes.push({ id: change.id, status: "held" });
      continue;
    }
    const entryId = change.kind === "add" ? change.entryId : (landedIn.get(change.entryId) ?? change.entryId);
    const outcome = await applyQueuedChange(user, change, entryId);
    if (outcome.status !== "done") stuck.add(change.entryId);
    else if (outcome.entryId && outcome.entryId !== change.entryId) landedIn.set(change.entryId, outcome.entryId);
    outcomes.push(outcome);
  }
  return outcomes;
}
