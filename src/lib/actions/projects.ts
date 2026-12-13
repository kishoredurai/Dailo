"use server";

import { and, eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { projects, workLogs } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
import { MAX_DURATION_MINUTES } from "@/lib/duration";
import { type ProjectInput, projectInputSchema, projectSlug } from "@/lib/projects";
import { requireUser } from "@/lib/session";

const idSchema = z.uuid();
const DUPLICATE_NAME = "You already have a project with this name.";
const NOT_FOUND = "That project no longer exists.";

/** Names that differ only in case or punctuation would share an @handle in quick entry. */
async function hasHandleConflict(userId: string, name: string, exceptId?: string) {
  const handle = projectSlug(name);
  const rows = await db.select({ id: projects.id, name: projects.name }).from(projects).where(eq(projects.userId, userId));
  return rows.some((row) => row.id !== exceptId && projectSlug(row.name) === handle);
}

export async function createProject(input: ProjectInput): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const parsed = projectInputSchema.safeParse(input);
  if (!parsed.success) return fail("Please fix the highlighted fields.", z.flattenError(parsed.error).fieldErrors);
  if (await hasHandleConflict(user.id, parsed.data.name)) return fail(DUPLICATE_NAME, { name: [DUPLICATE_NAME] });

  try {
    const [row] = await db
      .insert(projects)
      .values({ userId: user.id, ...parsed.data })
      .returning({ id: projects.id });
    refresh();
    return ok({ id: row.id });
  } catch (error) {
    if (isUniqueViolation(error)) return fail(DUPLICATE_NAME, { name: [DUPLICATE_NAME] });
    throw error;
  }
}

export async function updateProject(id: string, input: ProjectInput): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);
  const parsed = projectInputSchema.safeParse(input);
  if (!parsed.success) return fail("Please fix the highlighted fields.", z.flattenError(parsed.error).fieldErrors);
  if (await hasHandleConflict(user.id, parsed.data.name, id)) return fail(DUPLICATE_NAME, { name: [DUPLICATE_NAME] });

  try {
    const updated = await db
      .update(projects)
      .set(parsed.data)
      .where(and(eq(projects.id, id), eq(projects.userId, user.id)))
      .returning({ id: projects.id });
    if (updated.length === 0) return fail(NOT_FOUND);
    refresh();
    return ok();
  } catch (error) {
    if (isUniqueViolation(error)) return fail(DUPLICATE_NAME, { name: [DUPLICATE_NAME] });
    throw error;
  }
}

export async function setProjectArchived(id: string, archived: boolean): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);

  const updated = await db
    .update(projects)
    .set({ isArchived: archived === true })
    .where(and(eq(projects.id, id), eq(projects.userId, user.id)))
    .returning({ id: projects.id });
  if (updated.length === 0) return fail(NOT_FOUND);
  refresh();
  return ok();
}

/**
 * Entries survive deletion as general work; the foreign key clears their project.
 * A day keeps one general entry, so a day that already has one takes the project's
 * entry into it.
 */
export async function deleteProject(id: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);

  const deleted = await db.transaction(async (tx) => {
    await tx.execute(sql`
      with moved as (
        select entry.id, entry.content, entry.duration_minutes, general.id as general_id
        from ${workLogs} entry
        join ${workLogs} general
          on general.user_id = entry.user_id and general.work_date = entry.work_date and general.project_id is null
        where entry.project_id = ${id} and entry.user_id = ${user.id}
      ),
      merged as (
        update ${workLogs} general
        set content = general.content || E'\n\n' || moved.content,
            duration_minutes = least(general.duration_minutes + moved.duration_minutes, ${MAX_DURATION_MINUTES}::integer)
        from moved
        where general.id = moved.general_id
        returning moved.id
      )
      delete from ${workLogs} where id in (select id from merged)
    `);
    await tx
      .update(workLogs)
      .set({ category: "GENERAL" })
      .where(and(eq(workLogs.projectId, id), eq(workLogs.userId, user.id)));
    return tx
      .delete(projects)
      .where(and(eq(projects.id, id), eq(projects.userId, user.id)))
      .returning({ id: projects.id });
  });
  if (deleted.length === 0) return fail(NOT_FOUND);
  refresh();
  return ok();
}
