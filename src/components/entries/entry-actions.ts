import { startTransition } from "react";
import { toast } from "sonner";
import type { EntryChange } from "@/components/quick-entry-provider";
import { deleteWorkLog, logWork } from "@/lib/actions/work-logs";
import type { DayLog } from "@/lib/work-logs";

type ApplyChanges = (changes: EntryChange[]) => void;

export const entryProjectName = (entry: Pick<DayLog, "project">) => entry.project?.name ?? "General";

/** Brings back a deleted entry under its old id, or adds it to the entry that has since taken its place. */
export function restoreEntry(entry: DayLog, apply: ApplyChanges) {
  startTransition(async () => {
    apply([{ type: "upsert", entry }]);
    const input = {
      content: entry.content,
      projectId: entry.project?.id ?? null,
      durationMinutes: entry.durationMinutes,
      workDate: entry.workDate,
    };
    const result = await logWork(input, entry.id).catch(() => null);
    if (!result?.ok) toast.error(result?.error ?? "Couldn't restore that entry.");
  });
}

export function deleteEntry(entry: DayLog, apply: ApplyChanges) {
  startTransition(async () => {
    apply([{ type: "remove", id: entry.id }]);
    const result = await deleteWorkLog(entry.id).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.error ?? "Couldn't delete that entry. Please try again.");
      return;
    }
    toast(`Deleted the ${entryProjectName(entry)} entry`, {
      action: { label: "Undo", onClick: () => restoreEntry(entry, apply) },
    });
  });
}
