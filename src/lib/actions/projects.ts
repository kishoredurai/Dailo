"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { projects, workLogs } from "@/db/schema";
import { type ActionResult, fail, ok } from "@/lib/action-result";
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

/** Work logs survive deletion as general work; the foreign key clears their project. */
export async function deleteProject(id: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!idSchema.safeParse(id).success) return fail(NOT_FOUND);

  const deleted = await db.transaction(async (tx) => {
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
