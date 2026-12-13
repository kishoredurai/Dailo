import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { projects, workLogs } from "@/db/schema";
import type { RestorableBackup } from "@/lib/backup/format";
import { MAX_DURATION_MINUTES } from "@/lib/duration";
import { appendContent } from "@/lib/entry-content";

export type RestoreSummary = {
  projectsAdded: number;
  entriesAdded: number;
  /** Entries added to one this account already had for the same project and day. */
  entriesMerged: number;
  entriesSkipped: number;
};

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

type SlotEntry = { id: string; content: string; durationMinutes: number };

function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) chunks.push(items.slice(start, start + size));
  return chunks;
}

const slotKey = (workDate: string, projectId: string | null) => `${workDate}|${projectId ?? ""}`;

/** Who owns each of these ids, for those that already exist. */
async function ownersOf(tx: Transaction, table: typeof projects | typeof workLogs, ids: readonly string[]) {
  const owners = new Map<string, string>();
  for (const batch of chunk([...new Set(ids)], 5_000)) {
    const rows = await tx.select({ id: table.id, userId: table.userId }).from(table).where(inArray(table.id, batch));
    for (const row of rows) owners.set(row.id, row.userId);
  }
  return owners;
}

/** The account's entries on these days, by project and day. */
async function entriesOn(tx: Transaction, userId: string, dates: readonly string[]) {
  const slots = new Map<string, SlotEntry>();
  for (const batch of chunk([...new Set(dates)], 5_000)) {
    const rows = await tx
      .select({
        id: workLogs.id,
        projectId: workLogs.projectId,
        workDate: workLogs.workDate,
        content: workLogs.content,
        durationMinutes: workLogs.durationMinutes,
      })
      .from(workLogs)
      .where(and(eq(workLogs.userId, userId), inArray(workLogs.workDate, batch)));
    for (const { projectId, workDate, ...entry } of rows) slots.set(slotKey(workDate, projectId), entry);
  }
  return slots;
}

/**
 * Merges a backup into the account in one transaction. Projects match existing ones by id or
 * name; entries that are already here are skipped. Ids taken by another account get fresh ones,
 * and entries may only point at this account's projects, otherwise they become general work.
 * Each day keeps one entry per project, so an entry for a day and project that already has
 * one is added to it, unless its text is already in there.
 */
export async function restoreBackup(userId: string, backup: RestorableBackup): Promise<RestoreSummary> {
  return db.transaction(async (tx) => {
    const projectOwners = await ownersOf(tx, projects, backup.projects.map((project) => project.id));
    const own = await tx.select({ id: projects.id, name: projects.name }).from(projects).where(eq(projects.userId, userId));
    const ownProjectIds = new Set(own.map((project) => project.id));
    const projectIdByName = new Map(own.map((project) => [project.name.toLowerCase(), project.id]));

    const projectIds = new Map<string, string>();
    const newProjects: (typeof projects.$inferInsert)[] = [];
    for (const project of backup.projects) {
      if (projectIds.has(project.id)) continue;
      const existing = ownProjectIds.has(project.id) ? project.id : projectIdByName.get(project.name.toLowerCase());
      if (existing) {
        projectIds.set(project.id, existing);
        continue;
      }
      const id = projectOwners.has(project.id) ? crypto.randomUUID() : project.id;
      newProjects.push({
        id,
        userId,
        name: project.name,
        colorHex: project.colorHex,
        isArchived: project.isArchived,
        createdAt: project.createdAt ? new Date(project.createdAt) : undefined,
      });
      projectIds.set(project.id, id);
      projectIdByName.set(project.name.toLowerCase(), id);
    }
    for (const batch of chunk(newProjects, 1_000)) await tx.insert(projects).values(batch);

    const entryOwners = await ownersOf(tx, workLogs, backup.entries.map((entry) => entry.id));
    const slots = await entriesOn(tx, userId, backup.entries.map((entry) => entry.workDate));
    const seen = new Set<string>();
    const newEntries = new Map<string, typeof workLogs.$inferInsert & SlotEntry>();
    const changed = new Set<SlotEntry>();
    let merged = 0;

    for (const entry of backup.entries) {
      if (seen.has(entry.id) || entryOwners.get(entry.id) === userId) continue;
      seen.add(entry.id);
      const projectId = entry.projectId
        ? (projectIds.get(entry.projectId) ?? (ownProjectIds.has(entry.projectId) ? entry.projectId : null))
        : null;
      const key = slotKey(entry.workDate, projectId);

      const slot = newEntries.get(key) ?? slots.get(key);
      if (slot) {
        if (slot.content.includes(entry.content)) continue;
        slot.content = appendContent(slot.content, entry.content);
        slot.durationMinutes = Math.min(slot.durationMinutes + entry.durationMinutes, MAX_DURATION_MINUTES);
        if (!newEntries.has(key)) changed.add(slot);
        merged++;
        continue;
      }

      newEntries.set(key, {
        id: entryOwners.has(entry.id) ? crypto.randomUUID() : entry.id,
        userId,
        projectId,
        category: projectId ? "PROJECT" : "GENERAL",
        content: entry.content,
        durationMinutes: entry.durationMinutes,
        workDate: entry.workDate,
        createdAt: entry.createdAt ? new Date(entry.createdAt) : undefined,
      });
    }

    for (const batch of chunk([...newEntries.values()], 1_000)) await tx.insert(workLogs).values(batch);
    for (const { id, content, durationMinutes } of changed) {
      await tx.update(workLogs).set({ content, durationMinutes }).where(eq(workLogs.id, id));
    }

    return {
      projectsAdded: newProjects.length,
      entriesAdded: newEntries.size,
      entriesMerged: merged,
      entriesSkipped: backup.entries.length - newEntries.size - merged,
    };
  });
}
