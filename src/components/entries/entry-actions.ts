import { startTransition } from "react";
import { toast } from "sonner";
import type { EntryChange } from "@/components/quick-entry-provider";
import { type Outbox, toastKept } from "@/components/sync/outbox-provider";
import { deleteWorkLog, logWork } from "@/lib/actions/work-logs";
import { randomId } from "@/lib/ids";
import { entryState } from "@/lib/outbox";
import type { DayLog } from "@/lib/work-logs";

type ApplyChanges = (changes: EntryChange[]) => void;

export const entryProjectName = (entry: Pick<DayLog, "project">) => entry.project?.name ?? "General";

const inputOf = (entry: DayLog) => ({
  content: entry.content,
  projectId: entry.project?.id ?? null,
  durationMinutes: entry.durationMinutes,
  workDate: entry.workDate,
});

/** Brings back a deleted entry under its old id, or adds it to the entry that has since taken its place. */
export function restoreEntry(entry: DayLog, apply: ApplyChanges, outbox: Outbox) {
  if (outbox.shouldQueue()) {
    if (!outbox.restoreEntry(entry)) toast.error("Couldn't restore that entry.");
    return;
  }
  startTransition(async () => {
    apply([{ type: "upsert", entry }]);
    const changeId = randomId();
    const sent = await outbox.send(() => logWork(inputOf(entry), entry.id, changeId));
    if (!sent.reached) {
      const kept = outbox.queue({ id: changeId, kind: "add", entryId: entry.id, sent: sent.maybeSent, ...entryState(entry) });
      if (!kept) toast.error("Couldn't restore that entry.");
      return;
    }
    if (!sent.result.ok) toast.error(sent.result.error ?? "Couldn't restore that entry.");
  });
}

export function deleteEntry(entry: DayLog, apply: ApplyChanges, outbox: Outbox) {
  const title = `Deleted the ${entryProjectName(entry)} entry`;
  if (outbox.shouldQueue()) {
    if (!outbox.deleteEntry(entry)) toast.error("Couldn't delete that entry. Please try again.");
    else toastKept(outbox, title, () => restoreEntry(entry, apply, outbox));
    return;
  }
  startTransition(async () => {
    apply([{ type: "remove", id: entry.id }]);
    const changeId = randomId();
    const sent = await outbox.send(() => deleteWorkLog(entry.id, changeId));
    if (!sent.reached) {
      const kept = outbox.queue({ id: changeId, kind: "delete", entryId: entry.id, base: entryState(entry), sent: sent.maybeSent });
      if (kept) toastKept(outbox, title, () => restoreEntry(entry, apply, outbox));
      else toast.error("Couldn't delete that entry. Please try again.");
      return;
    }
    if (!sent.result.ok) {
      toast.error(sent.result.error ?? "Couldn't delete that entry. Please try again.");
      return;
    }
    toast(title, {
      action: { label: "Undo", onClick: () => restoreEntry(entry, apply, outbox) },
    });
  });
}
