"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { isDateKey } from "@/lib/dates";
import { listDayLogs } from "@/lib/queries/work-logs";
import { requireUser } from "@/lib/session";
import { addWork, deleteWork, editWork, type EntrySnapshot, undoAddition } from "@/lib/work-log-changes";
import type { DayLog, EntryAddition, EntryInput } from "@/lib/work-logs";

/** The day's entries, so the composer can show what new work would be added to. */
export async function getDayEntries(date: string): Promise<DayLog[]> {
  const user = await requireUser();
  if (!isDateKey(date)) return [];
  return listDayLogs(user.id, date);
}

/**
 * Adds to the day's entry for a project, starting it if there isn't one yet.
 * `clientId` becomes the id of a new entry so the browser can show it before the
 * server answers; adding again under that id changes nothing. Sending it again
 * under the same `changeId` changes nothing either.
 */
export async function logWork(
  input: EntryAddition,
  clientId?: string,
  changeId?: string,
): Promise<ActionResult<{ id: string; previous: EntrySnapshot | null; next: EntrySnapshot }>> {
  const user = await requireUser();
  const result = await addWork(user, input, { entryId: clientId, changeId });
  if (result.ok) refresh();
  return result;
}

/** Reverts what `logWork` did, as long as nothing has changed the entry since. */
export async function undoLogWork(
  id: string,
  change: { previous: EntrySnapshot | null; next: EntrySnapshot },
): Promise<ActionResult> {
  const user = await requireUser();
  const result = await undoAddition(user, id, change);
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
  changeId?: string,
): Promise<ActionResult<{ id: string; merged: boolean }>> {
  const user = await requireUser();
  const result = await editWork(user, id, input, { changeId });
  if (result.ok) refresh();
  return result;
}

export async function deleteWorkLog(id: string, changeId?: string): Promise<ActionResult> {
  const user = await requireUser();
  const result = await deleteWork(user, id, { changeId });
  if (result.ok) refresh();
  return result;
}
