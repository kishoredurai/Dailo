import { z } from "zod";
import { ENTRY_CONTENT_MAX } from "@/lib/entry-content";
import type { DayLog } from "@/lib/work-logs";

/** The most changes one sync request carries; a longer queue goes over several. */
export const SYNC_BATCH_MAX = 50;

const id = z.uuid();
// Each change is checked properly when it's applied, so one bad change fails alone; these only bound the request.
const fields = {
  content: z.string().max(ENTRY_CONTENT_MAX * 2),
  durationMinutes: z.number().int(),
  workDate: z.string().max(10),
  projectId: z.uuid().nullable(),
};
const base = z.object(fields);

export const syncRequestSchema = z.object({
  changes: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({ id, kind: z.literal("add"), entryId: id, ...fields }),
        z.object({ id, kind: z.literal("edit"), entryId: id, base, next: z.object(fields) }),
        z.object({ id, kind: z.literal("delete"), entryId: id, base }),
      ]),
    )
    .min(1)
    .max(SYNC_BATCH_MAX),
});

/**
 * What the browser last saw of an entry. An edit or delete made on top of it only goes
 * through if the entry still holds exactly this, so it never overwrites work saved elsewhere.
 */
export type EntryBase = z.infer<typeof base>;

/**
 * A change made while offline, as it's sent once the connection is back. `id` is the
 * change's own, so sending it again does nothing; `entryId` is the entry it's about, or
 * for an addition, the id a new entry would take.
 */
export type QueuedChange = z.infer<typeof syncRequestSchema>["changes"][number];

/** What became of a queued change. One that's held wasn't tried, because an earlier change to its entry didn't go through. */
export type ChangeOutcome =
  | { id: string; status: "done"; entryId: string | null }
  | { id: string; status: "failed"; error: string }
  | { id: string; status: "conflict"; current: DayLog | null }
  | { id: string; status: "held" };
