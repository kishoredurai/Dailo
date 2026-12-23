"use client";

import { CloudIcon, type LucideIcon, MonitorSmartphoneIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { EntryContent } from "@/components/entries/entry-content";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogFooter,
} from "@/components/responsive-dialog";
import { dayLabel, ProjectMark, projectName } from "@/components/sync/change-label";
import { useOutbox } from "@/components/sync/outbox-provider";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/duration";
import { type EntryState, localVersion, type PendingChange } from "@/lib/outbox";

type Versions = { change: PendingChange; mine: EntryState | null; saved: EntryState | null };

/** Puts this device's version of an entry next to the one saved elsewhere, to pick which to keep. */
export function ReviewDialog() {
  const outbox = useOutbox();
  const { changes, reviewing, review, today } = outbox;
  const change = changes.find((candidate) => candidate.id === reviewing && candidate.status === "conflict");
  // What was shown stays while the dialog closes, after the choice has taken the change out of the queue.
  const [versions, setVersions] = useState<Versions | null>(null);
  if (change && versions?.change !== change) {
    setVersions({ change, mine: localVersion(changes, change.id), saved: change.current ?? null });
  }

  const mine = versions?.mine ?? null;
  const saved = versions?.saved ?? null;
  const description = !saved
    ? "This entry was deleted on another device before your change here could be saved."
    : !mine
      ? "You deleted this entry here, but it was changed on another device before that could be saved."
      : "This entry was changed on another device before your change here could be saved.";

  function choose(keepMine: boolean) {
    if (!versions) return;
    review(null);
    if (keepMine) outbox.keepMine(versions.change.id);
    else outbox.discard(versions.change.id);
  }

  return (
    <ResponsiveDialog
      open={Boolean(change)}
      onOpenChange={(open) => {
        if (!open) review(null);
      }}
      title="Changed on another device"
      description={`${description} Choose which version to keep.`}
      className="sm:max-w-2xl"
    >
      <ResponsiveDialogBody className="grid gap-3 sm:grid-cols-2">
        <Version label="On this device" icon={MonitorSmartphoneIcon} state={mine} today={today} />
        <Version label="Saved in Dailo" icon={CloudIcon} state={saved} today={today} />
      </ResponsiveDialogBody>
      <ResponsiveDialogFooter>
        <Button variant="outline" onClick={() => choose(false)}>
          {saved ? "Keep the saved version" : "Leave it deleted"}
        </Button>
        <Button variant={mine ? "default" : "destructive"} onClick={() => choose(true)}>
          {!mine ? "Delete it" : saved ? "Keep this device's version" : "Bring it back"}
        </Button>
      </ResponsiveDialogFooter>
    </ResponsiveDialog>
  );
}

type VersionProps = { label: string; icon: LucideIcon; state: EntryState | null; today: string | null };

function Version({ label, icon: Icon, state, today }: VersionProps) {
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-xl border bg-muted/30 p-3">
      <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon className="size-3.5" aria-hidden />
        {label}
      </h3>
      {state ? (
        <>
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs">
            <ProjectMark project={state.project} />
            <span className="font-medium">{projectName(state.project)}</span>
            <span className="text-muted-foreground">· {dayLabel(state.workDate, today)}</span>
            {state.durationMinutes > 0 && (
              <span className="text-muted-foreground tabular-nums">· {formatDuration(state.durationMinutes)}</span>
            )}
          </p>
          <EntryContent content={state.content} className="max-h-64 overflow-y-auto text-sm" />
        </>
      ) : (
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Trash2Icon className="size-3.5" aria-hidden />
          Deleted
        </p>
      )}
    </section>
  );
}
