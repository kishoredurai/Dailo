"use client";

import {
  CloudAlertIcon,
  CloudUploadIcon,
  EllipsisIcon,
  InboxIcon,
  LockIcon,
  OctagonAlertIcon,
  PencilIcon,
  PlusIcon,
  StickyNoteIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { motion, useMotionValue, useTransform } from "motion/react";
import { EntryContent } from "@/components/entries/entry-content";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDuration } from "@/lib/duration";
import { countTags } from "@/lib/entry-content";
import type { SyncMark } from "@/lib/outbox";
import { cn } from "@/lib/utils";
import { type DayLog, READ_ONLY_ENTRIES } from "@/lib/work-logs";

/** How far a card must be dragged before letting go deletes it. */
const SWIPE_THRESHOLD = 96;

const spring = { type: "spring", bounce: 0.15, duration: 0.4 } as const;

/** `pending` while the server is saving it; `sync` when this device has changes to it the server doesn't have yet. */
export type ViewLog = DayLog & { pending?: boolean; sync?: SyncMark };

type EntryCardProps = {
  entry: ViewLog;
  swipeEnabled: boolean;
  /** Shown without any way to change it. */
  readOnly?: boolean;
  onEdit: () => void;
  onAddMore: () => void;
  onDelete: () => void;
  /** Shows what's wrong with a change to the entry that couldn't be synced. */
  onSyncIssue?: () => void;
};

/** A day's entry for one project: its text with highlights, the time on it, and its actions. */
export function EntryCard({ entry, swipeEnabled, readOnly = false, onEdit, onAddMore, onDelete, onSyncIssue }: EntryCardProps) {
  const x = useMotionValue(0);
  const deleteOpacity = useTransform(x, [-SWIPE_THRESHOLD, -16], [1, 0]);
  const name = entry.project?.name ?? "General";
  const tags = countTags(entry.content);
  const swipeable = swipeEnabled && !readOnly;
  const editable = !readOnly && !entry.pending;

  // Clicking the text edits it, unless the click was selecting text or following a link.
  function onBodyClick(event: React.MouseEvent) {
    if (!editable || (event.target as HTMLElement).closest("a")) return;
    if (window.getSelection()?.toString()) return;
    onEdit();
  }

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
      transition={spring}
      className="relative"
      aria-label={`${name} entry`}
    >
      {swipeable && (
        <motion.div
          aria-hidden
          style={{ opacity: deleteOpacity }}
          className="absolute inset-0 flex items-center justify-end gap-1.5 rounded-2xl px-4 text-sm font-medium text-destructive"
        >
          Delete
          <Trash2Icon className="size-4" />
        </motion.div>
      )}

      <motion.div
        drag={swipeable && !entry.pending ? "x" : false}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0.55, right: 0.05 }}
        dragSnapToOrigin
        onDragEnd={(_, info) => {
          if (info.offset.x < -SWIPE_THRESHOLD) onDelete();
        }}
        style={{ x, touchAction: "pan-y" }}
        className={cn(
          "group relative rounded-2xl surface ring-1 ring-foreground/10 hover-lift",
          entry.pending && "opacity-60",
        )}
      >
        <header className="flex items-center gap-2 px-4 pt-3">
          {entry.project ? (
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: entry.project.colorHex }} />
          ) : (
            <InboxIcon className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <h2 className="truncate text-sm font-semibold">{name}</h2>
          {entry.project?.isArchived && (
            <Badge variant="outline" className="text-[10px]">
              Archived
            </Badge>
          )}
          {tags.blocker > 0 && (
            <span
              title={`${tags.blocker} ${tags.blocker === 1 ? "blocker" : "blockers"}`}
              className="inline-flex items-center gap-0.5 text-xs font-medium text-destructive"
            >
              <OctagonAlertIcon className="size-3.5" />
              {tags.blocker}
            </span>
          )}
          {tags.note > 0 && (
            <span
              title={`${tags.note} ${tags.note === 1 ? "note" : "notes"}`}
              className="inline-flex items-center gap-0.5 text-xs font-medium text-amber-600 dark:text-amber-400"
            >
              <StickyNoteIcon className="size-3.5" />
              {tags.note}
            </span>
          )}
          {entry.sync === "waiting" && (
            <span
              title="Saved on this device. It syncs once Dailo can be reached."
              className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground"
            >
              <CloudUploadIcon className="size-3.5" aria-hidden />
              <span className="sr-only sm:not-sr-only">Waiting to sync</span>
            </span>
          )}
          <span className="ml-auto shrink-0 text-xs font-medium tabular-nums">
            {entry.durationMinutes ? formatDuration(entry.durationMinutes) : "No time"}
          </span>
          {readOnly ? (
            <span title={READ_ONLY_ENTRIES} className="-my-1 -mr-2 flex size-8 items-center justify-center text-muted-foreground">
              <LockIcon className="size-3.5" aria-hidden />
              <span className="sr-only">Read-only</span>
            </span>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={entry.pending}
                  className="-my-1 -mr-2 text-muted-foreground"
                  aria-label={`Actions for the ${name} entry`}
                >
                  <EllipsisIcon />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onSelect={onEdit}>
                  <PencilIcon />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onAddMore}>
                  <PlusIcon />
                  Add more
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                  <Trash2Icon />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </header>
        <div onClick={onBodyClick} className={cn("px-4 pt-1.5 pb-3.5", editable && "cursor-text")}>
          <EntryContent content={entry.content} />
        </div>
        {(entry.sync === "conflict" || entry.sync === "failed") && (
          <div
            className={cn(
              "flex items-center gap-2 rounded-b-2xl border-t px-4 py-2 text-xs",
              entry.sync === "conflict"
                ? "border-amber-500/20 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                : "border-destructive/20 bg-destructive/10 text-destructive",
            )}
          >
            {entry.sync === "conflict" ? (
              <TriangleAlertIcon className="size-3.5 shrink-0" aria-hidden />
            ) : (
              <CloudAlertIcon className="size-3.5 shrink-0" aria-hidden />
            )}
            <span className="min-w-0 flex-1">
              {entry.sync === "conflict"
                ? "Changed on another device while you were offline."
                : "A change you made offline couldn't be saved."}
            </span>
            <Button variant="outline" size="xs" className="-my-1 shrink-0 bg-background/60" onClick={onSyncIssue}>
              {entry.sync === "conflict" ? "Review" : "See why"}
            </Button>
          </div>
        )}
      </motion.div>
    </motion.li>
  );
}
