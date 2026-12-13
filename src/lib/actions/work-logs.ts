"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { projects, workLogs } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { requireUser } from "@/lib/session";
import { TASK_STATUSES, type TaskStatus, type WorkLogInput, workLogInputSchema } from "@/lib/work-logs";

const idSchema = z.uuid();
const NOT_FOUND = "That entry no longer exists.";
const INVALID = "Please check the entry and try again.";

/** Projects are only assignable by their owner; archived ones stay valid for older entries. */
async function ownsProject(userId: string, projectId: string | null) {
  if (!projectId) return true;
  const [row] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  return Boolean(row);
}

function toRow(data: z.output<typeof workLogInputSchema>) {
  return { ...data, category: data.projectId ? ("PROJECT" as const) : ("GENERAL" as const) };
}

/**
 * `clientId` lets the browser render the entry under its final id before the server
 * answers. Retrying with an id the user already owns is a no-op success.
 */
export async function createWorkLog(input: WorkLogInput, clientId?: string): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  if (clientId !== undefined && !idSchema.safeParse(clientId).success) return fail(INVALID);
  const parsed = workLogInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? INVALID, z.flattenError(parsed.error).fieldErrors);
  if (!(await ownsProject(user.id, parsed.data.projectId))) return fail("That project isn't available.");

  try {
    const [row] = await db
      .insert(workLogs)
      .values({ id: clientId, userId: user.id, ...toRow(parsed.data) })
      .returning({ id: workLogs.id });
    refresh();
    return ok({ id: row.id });
  } catch (error) {
    if (!clientId || !isUniqueViolation(error)) throw error;
    const [existing] = await db
      .select({ id: workLogs.id })
      .from(workLogs)
      .where(and(eq(workLogs.id, clientId), eq(workLogs.userId, user.id)));
    return existing ? ok({ id: existing.id }) : fail(INVALID);
  }
}

export async function updateWorkLog(id: string, input: WorkLogInput): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);
  const parsed = workLogInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? INVALID, z.flattenError(parsed.error).fieldErrors);
  if (!(await ownsProject(user.id, parsed.data.projectId))) return fail("That project isn't available.");

  const updated = await db
    .update(workLogs)
    .set(toRow(parsed.data))
    .where(and(eq(workLogs.id, id), eq(workLogs.userId, user.id)))
    .returning({ id: workLogs.id });
  if (updated.length === 0) return fail(NOT_FOUND);
  refresh();
  return ok();
}

export async function setWorkLogStatus(id: string, status: TaskStatus): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success || !TASK_STATUSES.includes(status)) return fail(INVALID);

  const updated = await db
    .update(workLogs)
    .set({ status })
    .where(and(eq(workLogs.id, id), eq(workLogs.userId, user.id)))
    .returning({ id: workLogs.id });
  if (updated.length === 0) return fail(NOT_FOUND);
  refresh();
  return ok();
}

export async function deleteWorkLog(id: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);

  const deleted = await db
    .delete(workLogs)
    .where(and(eq(workLogs.id, id), eq(workLogs.userId, user.id)))
    .returning({ id: workLogs.id });
  if (deleted.length === 0) return fail(NOT_FOUND);
  refresh();
  return ok();
}
