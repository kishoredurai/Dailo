"use server";

import { and, eq, isNull, ne } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { projects, workLogs } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { isDateKey, todayKey } from "@/lib/dates";
import { MAX_DURATION_MINUTES } from "@/lib/duration";
import { appendContent, ENTRY_CONTENT_MAX } from "@/lib/entry-content";
import { listDayLogs } from "@/lib/queries/work-logs";
import { type CurrentUser, requireUser } from "@/lib/session";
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

const idSchema = z.uuid();
const NOT_FOUND = "That entry no longer exists.";
const INVALID = "Please check the entry and try again.";
const TOO_LONG = "That would make the entry too long. Edit it to make room first.";
const OVER_A_DAY = "That would put the entry over 24 hours.";
const UNAVAILABLE_PROJECT = "That project isn't available.";

/** What an entry held at one point, so a change to it can be undone. */
export type EntrySnapshot = { content: string; durationMinutes: number };

const snapshotSchema = z.object({
  content: z.string().max(ENTRY_CONTENT_MAX),
  durationMinutes: z.number().int().min(0).max(MAX_DURATION_MINUTES),
});
const loggedChangeSchema = z.object({ previous: snapshotSchema.nullable(), next: snapshotSchema });

function invalid(error: z.ZodError) {
  return fail(error.issues[0]?.message ?? INVALID, z.flattenError(error).fieldErrors);
}

const outsideWindow = () => fail(OUTSIDE_EDIT_WINDOW, { workDate: [OUTSIDE_EDIT_WINDOW] });

/** Whether entries on `workDate` can still be changed, judged by the day it is where the user lives. */
const canChange = (user: CurrentUser, workDate: string) => isEditableDate(workDate, todayKey(user.timezone));

/** Projects are only assignable by their owner; archived ones stay valid for older entries. */
async function ownsProject(userId: string, projectId: string | null) {
  if (!projectId) return true;
  const [row] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  return Boolean(row);
}

const categoryFor = (projectId: string | null) => (projectId ? ("PROJECT" as const) : ("GENERAL" as const));

/** The one entry a user can have for a project (or for general work) on a day. */
function inSlot(userId: string, workDate: string, projectId: string | null) {
  return and(
    eq(workLogs.userId, userId),
    eq(workLogs.workDate, workDate),
    projectId ? eq(workLogs.projectId, projectId) : isNull(workLogs.projectId),
  );
}

/** The day's entries, so the composer can show what new work would be added to. */
export async function getDayEntries(date: string): Promise<DayLog[]> {
  const user = await requireUser();
  if (!isDateKey(date)) return [];
  return listDayLogs(user.id, date);
}

/**
 * Adds to the day's entry for a project, starting it if there isn't one yet.
 * `clientId` becomes the id of a new entry so the browser can show it before the
 * server answers; adding again under that id changes nothing.
 */
export async function logWork(
  input: EntryAddition,
  clientId?: string,
): Promise<ActionResult<{ id: string; previous: EntrySnapshot | null; next: EntrySnapshot }>> {
  const user = await requireUser();
  if (clientId !== undefined && !idSchema.safeParse(clientId).success) return fail(INVALID);
  const parsed = entryAdditionSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { content, projectId, durationMinutes, workDate } = parsed.data;
  if (!canChange(user, workDate)) return outsideWindow();
  if (!(await ownsProject(user.id, projectId))) return fail(UNAVAILABLE_PROJECT);

  for (let attempt = 1; ; attempt++) {
    try {
      const result = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: workLogs.id, content: workLogs.content, durationMinutes: workLogs.durationMinutes })
          .from(workLogs)
          .where(inSlot(user.id, workDate, projectId))
          .for("update");

        if (!existing) {
          if (!content) return fail("Describe what you worked on.", { content: ["Describe what you worked on."] });
          const [row] = await tx
            .insert(workLogs)
            .values({ id: clientId, userId: user.id, projectId, category: categoryFor(projectId), content, durationMinutes, workDate })
            .returning({ id: workLogs.id });
          return ok({ id: row.id, previous: null, next: { content, durationMinutes } });
        }

        const current = { content: existing.content, durationMinutes: existing.durationMinutes };
        if (existing.id === clientId) return ok({ id: existing.id, previous: null, next: current });
        if (!content && durationMinutes === 0) return fail("Write something or add time first.");

        const next = {
          content: appendContent(existing.content, content),
          durationMinutes: existing.durationMinutes + durationMinutes,
        };
        if (next.content.length > ENTRY_CONTENT_MAX) return fail(TOO_LONG);
        if (next.durationMinutes > MAX_DURATION_MINUTES) return fail(OVER_A_DAY);
        await tx.update(workLogs).set(next).where(eq(workLogs.id, existing.id));
        return ok({ id: existing.id, previous: current, next });
      });
      if (result.ok) refresh();
      return result;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Another save started the day's entry first; the retry adds to it instead.
      if (attempt >= 2) return fail(INVALID);
    }
  }
}

/** Reverts what `logWork` did, as long as nothing has changed the entry since. */
export async function undoLogWork(
  id: string,
  change: { previous: EntrySnapshot | null; next: EntrySnapshot },
): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);
  const parsed = loggedChangeSchema.safeParse(change);
  if (!parsed.success) return fail(INVALID);
  const { previous, next } = parsed.data;

  const result = await db.transaction(async (tx) => {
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
  if (result.ok) refresh();
  return result;
}

/**
 * Saves an edited entry. Moving it to a project and day that already have an entry
 * merges it into that one, which keeps its id.
 */
export async function updateWorkLog(
  id: string,
  input: EntryInput,
): Promise<ActionResult<{ id: string; merged: boolean }>> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);
  const parsed = entryInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const data = parsed.data;
  if (!canChange(user, data.workDate)) return outsideWindow();
  if (!(await ownsProject(user.id, data.projectId))) return fail(UNAVAILABLE_PROJECT);

  try {
    const result = await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ workDate: workLogs.workDate })
        .from(workLogs)
        .where(and(eq(workLogs.id, id), eq(workLogs.userId, user.id)))
        .for("update");
      if (!current) return fail(NOT_FOUND);
      if (!canChange(user, current.workDate)) return fail(READ_ONLY_ENTRIES);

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
      return ok({ id: occupant.id, merged: true });
    });
    if (result.ok) refresh();
    return result;
  } catch (error) {
    if (isUniqueViolation(error)) return fail("Another entry was just saved for that project and day. Try again.");
    throw error;
  }
}

export async function deleteWorkLog(id: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);

  const result = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ workDate: workLogs.workDate })
      .from(workLogs)
      .where(and(eq(workLogs.id, id), eq(workLogs.userId, user.id)))
      .for("update");
    if (!row) return fail(NOT_FOUND);
    if (!canChange(user, row.workDate)) return fail(READ_ONLY_ENTRIES);
    await tx.delete(workLogs).where(eq(workLogs.id, id));
    return ok();
  });
  if (result.ok) refresh();
  return result;
}
